/**
 * Nhập danh sách tài khoản học sinh Lớp 9 từ Excel vào Supabase.
 *
 * Cách chạy:
 *   npx tsx scripts/import-students.ts [đường/dẫn/tệp.xlsx]
 *
 * - Mật khẩu được băm giống hệt luồng đăng ký web: scrypt(password, salt, 64) hex.
 * - Idempotent: học sinh đã có (theo username_key) chỉ được cập nhật họ tên,
 *   mật khẩu, PIN, lớp; giữ nguyên id, ngày tạo, liên kết phụ huynh và tiến trình.
 * - Không bao giờ đụng vào tài khoản giáo viên/phụ huynh đã có.
 */
import "dotenv/config";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  formatFullNameError,
  formatPasswordError,
  formatPinError,
  formatUsernameError,
  normalizePassword,
  normalizeUsername,
  usernameKey,
} from "../src/services/authValidation";
import { DEFAULT_CLASS_ID } from "../src/data/schoolClasses";
import { HOMEROOM_TEACHER_USERNAME } from "../src/services/authValidation";

const TEACHER_USERNAME = HOMEROOM_TEACHER_USERNAME;

interface StudentRow {
  line: number;
  fullName: string;
  username: string;
  password: string;
  pin: string;
}

interface ExistingAccount {
  id: string;
  role: string;
  username: string;
  username_key: string;
  created_at: string;
  linked_children: unknown;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");
}

function readZipEntry(file: string, entry: string): string {
  // unzip có sẵn trên macOS/Linux/Git Bash; Windows 10+ cũng có tar hỗ trợ zip.
  try {
    return execFileSync("unzip", ["-p", file, entry], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return execFileSync("tar", ["-xOf", file, entry], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  }
}

function readXlsxStudents(file: string): StudentRow[] {
  const sharedXml = readZipEntry(file, "xl/sharedStrings.xml");
  const sharedStrings: string[] = [];
  for (const match of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const parts = [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) =>
      decodeXml(m[1])
    );
    sharedStrings.push(parts.join(""));
  }

  const sheetXml = readZipEntry(file, "xl/worksheets/sheet1.xml");
  const grid = new Map<number, Map<string, string>>();
  for (const rowMatch of sheetXml.matchAll(/<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const rowNumber = Number(rowMatch[1]);
    const cells = new Map<string, string>();
    for (const cellMatch of rowMatch[2].matchAll(
      /<c r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g
    )) {
      const column = cellMatch[1];
      const attrs = cellMatch[2];
      const inner = cellMatch[3];
      const valueMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
      if (!valueMatch) continue;
      const raw = decodeXml(valueMatch[1]);
      const isShared = /\bt="s"/.test(attrs);
      cells.set(column, isShared ? sharedStrings[Number(raw)] ?? "" : raw);
    }
    grid.set(rowNumber, cells);
  }

  const headerRow = grid.get(1);
  if (!headerRow) throw new Error("Không tìm thấy dòng tiêu đề ở tệp Excel.");
  const headerIndex = new Map<string, string>();
  for (const [column, value] of headerRow) {
    headerIndex.set(value.trim().toLowerCase(), column);
  }
  const findColumn = (...labels: string[]): string => {
    for (const label of labels) {
      const found = headerIndex.get(label.toLowerCase());
      if (found) return found;
    }
    throw new Error(
      `Không tìm thấy cột "${labels[0]}" trong tệp Excel. Các cột hiện có: ${[...headerRow.values()].join(", ")}`
    );
  };
  const nameColumn = findColumn("Họ và tên");
  const userColumn = findColumn("Tên đăng nhập", "Tên đăng nhập / mã học sinh");
  const passColumn = findColumn("Mật khẩu");
  const pinColumn = findColumn("Mã PIN liên kết phụ huynh", "Mã PIN");

  const rows: StudentRow[] = [];
  for (const [rowNumber, cells] of [...grid.entries()].sort((a, b) => a[0] - b[0])) {
    if (rowNumber === 1) continue;
    const fullName = (cells.get(nameColumn) ?? "").trim();
    const username = (cells.get(userColumn) ?? "").trim();
    if (!fullName && !username) continue;
    rows.push({
      line: rowNumber,
      fullName,
      username,
      password: normalizePassword(cells.get(passColumn) ?? ""),
      pin: (cells.get(pinColumn) ?? "").trim(),
    });
  }
  return rows;
}

async function loadAllAccounts(supabase: ReturnType<typeof createClient>): Promise<ExistingAccount[]> {
  const pageSize = 1000;
  const result: ExistingAccount[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("auth_accounts")
      .select("id,role,username,username_key,created_at,linked_children")
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Không đọc được auth_accounts: ${error.message}`);
    result.push(...((data ?? []) as ExistingAccount[]));
    if (!data || data.length < pageSize) break;
  }
  return result;
}

async function main() {
  const excelPath =
    process.argv[2] ??
    path.resolve("C:/Users/Admin/Downloads/danh_sach_tai_khoan.xlsx");
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    throw new Error("Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env");
  }

  const students = readXlsxStudents(excelPath);
  console.log(`Đọc ${students.length} dòng học sinh từ ${excelPath}`);

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const message = await supabase.from("auth_accounts").select("id", { count: "exact", head: true });
  if (message.error) throw new Error(`Không kết nối được Supabase: ${message.error.message}`);

  const existing = await loadAllAccounts(supabase);
  const byUsernameKey = new Map(existing.map((account) => [account.username_key, account]));

  // Chặn trùng tên đăng nhập ngay trong tệp Excel.
  const seen = new Map<string, number>();
  const duplicates = new Set<number>();
  for (const student of students) {
    const key = usernameKey(student.username);
    const first = seen.get(key);
    if (first !== undefined) {
      duplicates.add(student.line);
      console.error(`  ! Dòng ${student.line}: trùng tên đăng nhập "${student.username}" với dòng ${first}`);
    } else {
      seen.set(key, student.line);
    }
  }

  let created = 0;
  let updated = 0;
  const skipped: string[] = [];
  const errors: string[] = [];

  for (const student of students) {
    const label = `Dòng ${student.line} (${student.fullName || "?"})`;
    if (duplicates.has(student.line)) {
      skipped.push(`${label}: trùng tên đăng nhập trong Excel`);
      continue;
    }

    const validation =
      formatFullNameError(student.fullName) ||
      formatUsernameError(student.username) ||
      formatPasswordError(student.password) ||
      formatPinError(student.pin);
    if (validation) {
      errors.push(`${label}: ${validation}`);
      continue;
    }

    const username = normalizeUsername(student.username);
    const key = usernameKey(username);
    const current = byUsernameKey.get(key);

    if (current && current.role !== "student") {
      skipped.push(`${label}: tên đăng nhập "${username}" đã thuộc tài khoản ${current.role}, không ghi đè`);
      continue;
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = hashPassword(student.password, salt);

    if (current) {
      const { error } = await supabase
        .from("auth_accounts")
        .update({
          full_name: student.fullName,
          username,
          password_hash: passwordHash,
          salt,
          class_name: DEFAULT_CLASS_ID,
          parent_pin: student.pin,
          homeroom_teacher_username: TEACHER_USERNAME,
        })
        .eq("id", current.id);
      if (error) {
        errors.push(`${label}: ${error.message}`);
        continue;
      }
      updated += 1;
      console.log(`  ~ Cập nhật ${student.fullName} (${username})`);
    } else {
      const id = crypto.randomUUID();
      const { error } = await supabase.from("auth_accounts").insert({
        id,
        full_name: student.fullName,
        role: "student",
        username,
        username_key: key,
        password_hash: passwordHash,
        salt,
        created_at: new Date().toISOString(),
        class_name: DEFAULT_CLASS_ID,
        parent_pin: student.pin,
        linked_children: [],
        homeroom_teacher_username: TEACHER_USERNAME,
      });
      if (error) {
        errors.push(`${label}: ${error.message}`);
        continue;
      }
      created += 1;
      byUsernameKey.set(key, {
        id,
        role: "student",
        username,
        username_key: key,
        created_at: new Date().toISOString(),
        linked_children: [],
      });
      console.log(`  + Tạo ${student.fullName} (${username})`);
    }
  }

  const { count: studentCount } = await supabase
    .from("auth_accounts")
    .select("id", { count: "exact", head: true })
    .eq("role", "student");
  const { count: pinCount } = await supabase
    .from("auth_accounts")
    .select("id", { count: "exact", head: true })
    .eq("role", "student")
    .eq("class_name", DEFAULT_CLASS_ID)
    .not("parent_pin", "is", null);

  console.log("\n===== KẾT QUẢ =====");
  console.log(`Tạo mới: ${created}`);
  console.log(`Cập nhật: ${updated}`);
  console.log(`Bỏ qua: ${skipped.length}`);
  skipped.forEach((item) => console.log(`  - ${item}`));
  console.log(`Lỗi: ${errors.length}`);
  errors.forEach((item) => console.log(`  - ${item}`));
  console.log(`Tổng tài khoản học sinh trong Supabase: ${studentCount ?? "?"}`);
  console.log(`Học sinh Lớp ${DEFAULT_CLASS_ID} có PIN phụ huynh: ${pinCount ?? "?"}`);

  if (errors.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
