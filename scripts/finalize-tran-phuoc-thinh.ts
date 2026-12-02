/**
 * Hoàn tất hồ sơ Trần Phước Thịnh và liên kết tài khoản phụ huynh trong Supabase:
 * - Đánh dấu CAM KẾT/phiếu cam kết điện tử đã xác nhận, hoàn tất 100% 5 bước.
 * - Bật chia sẻ hồ sơ với phụ huynh.
 * - Biên soạn sẵn Hồ sơ tổng hợp 6 phần + tóm tắt hành trình AI vào student.summary.
 * - Tạo/ghi đè mật khẩu tài khoản phụ huynh PHTranPhuocThinh / 280212 và liên kết con.
 *
 * Idempotent: chạy lại nhiều lần vẫn giữ id, ngày tạo, các con khác và mật khẩu
 * phụ huynh luôn được đặt lại đúng 280212.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildStudentSummary } from "../src/utils/studentSummary";
import { DEFAULT_CLASS_ID } from "../src/data/schoolClasses";
import type {
  AIMessage,
  Experience,
  JourneyStep,
  LinkedChild,
  Student,
} from "../src/types";

const PROJECT_DIR = path.resolve(__dirname, "..");
const STUDENT_USERNAME = "TranPhuocThinh918";
const STUDENT_PASSWORD = "280212";
const STUDENT_PIN = "2802";
const PARENT_USERNAME = "PHTranPhuocThinh";
const PARENT_PASSWORD = "280212";
const PARENT_FULL_NAME = "Phụ huynh Trần Phước Thịnh";

const AI_JOURNEY_SUMMARY =
  "Trần Phước Thịnh đang ở bước CAM KẾT và đã hoàn thành đủ 5 bước Thu – Lọc – Thử – Chốt – Cam kết. Ở phần soi chiếu bản thân, em tự nhận học khá ổn các môn văn hóa; bài trắc nghiệm 20 câu cho kết quả Holland CIA (Nghiệp vụ 4 điểm, Nghiên cứu 3, Nghệ thuật 3) và xu hướng MBTI ENFP, phù hợp với môi trường ngăn nắp, có quy trình rõ ràng nhưng vẫn cần không gian sáng tạo. Điều kiện thực tế của em là gần nhà, tài chính gia đình ổn định vừa phải, sức khỏe ổn định; tiêu chí lọc là “gần nhà” và “vừa sức học”. Em đã trải nghiệm và cảm thấy hào hứng, sau đó chốt Trường THPT Phan Châu Trinh với hạn 19/11/2026, kèm thư gửi chính mình, phương án dự phòng khi áp lực ôn thi và 4 việc ngắn hạn trước 15/12/2026. Phiếu cam kết đã được em xác nhận điện tử; giáo viên và phụ huynh nên đồng hành bằng cách nhắc nhẹ nhịp học, giữ sức khỏe và theo dõi tiến độ các việc đã đặt.";

interface AccountRow {
  id: string;
  full_name: string;
  role: string;
  username: string;
  username_key: string;
  password_hash: string;
  salt: string;
  created_at: string;
  class_name: string | null;
  parent_pin: string | null;
  linked_children: unknown;
  homeroom_teacher_username: string | null;
}

interface StudentRecordRow {
  student_id: string;
  account_id: string;
  full_name: string;
  class_name: string;
  teacher_username: string;
  updated_at: string;
  student: Student;
}

function readEnv(): Record<string, string> {
  const raw = fs.readFileSync(path.join(PROJECT_DIR, ".env"), "utf8");
  const env: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[match[1]] = value;
  }
  return env;
}

const env = readEnv();
const SUPABASE_URL = (env.SUPABASE_URL || "").trim().replace(/\/$/, "");
const SERVICE_KEY = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
if (!SUPABASE_URL || !SERVICE_KEY) {
  throw new Error("Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env");
}

const REST_HEADERS: Record<string, string> = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

async function rest<T>(
  pathname: string,
  init: { method?: string; body?: unknown; prefer?: string } = {}
): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}${pathname}`, {
    method: init.method ?? "GET",
    headers: {
      ...REST_HEADERS,
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Supabase ${response.status} ${response.statusText}: ${text.slice(0, 400)}`
    );
  }
  return (text ? JSON.parse(text) : null) as T;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function formatVnTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())} ${pad(
    date.getDate()
  )}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function asLinkedChildren(value: unknown): LinkedChild[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is LinkedChild =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as LinkedChild).studentId === "string"
      )
    : [];
}

async function main(): Promise<Record<string, unknown>> {
  const studentKey = STUDENT_USERNAME.toLowerCase();
  const studentAccounts = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&username_key=eq.${encodeURIComponent(
      studentKey
    )}`
  );
  const studentAccount = studentAccounts[0];
  if (!studentAccount) {
    throw new Error(`Không tìm thấy tài khoản học sinh ${STUDENT_USERNAME}.`);
  }
  if (studentAccount.role !== "student") {
    throw new Error(
      `Tài khoản ${STUDENT_USERNAME} đang là ${studentAccount.role}, không ghi đè.`
    );
  }

  const studentId = `acc:${studentAccount.id}`;
  const recordRows = await rest<StudentRecordRow[]>(
    `/rest/v1/student_records?select=*&student_id=eq.${encodeURIComponent(
      studentId
    )}`
  );
  const existingRecord = recordRows[0];
  if (!existingRecord) {
    throw new Error(`Không tìm thấy hồ sơ student_records của ${studentId}.`);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const confirmedAt = formatVnTimestamp(now);
  const existing = existingRecord.student;
  const chosenOption =
    existing.commitment.chosenOption.trim() || "Trường THPT Phan Châu Trinh";

  const completedSet = new Set<JourneyStep>(existing.completedSteps ?? []);
  (["THU", "LỌC", "THỬ", "CHỐT", "CAM KẾT"] as JourneyStep[]).forEach((step) =>
    completedSet.add(step)
  );

  const baseStudent: Student = {
    ...existing,
    currentStep: "CAM KẾT",
    shareWithParent: true,
    completedSteps: Array.from(completedSet),
    consideredOptions: existing.consideredOptions.map((option) =>
      option.title === chosenOption ? { ...option, status: "Đã chọn" } : option
    ),
    commitment: {
      ...existing.commitment,
      chosenOption,
      studentConfirmedAt: confirmedAt,
    },
    summary: undefined,
  };

  const summary = buildStudentSummary(
    baseStudent,
    [] as AIMessage[],
    [] as Experience[]
  );
  summary.aiInteraction = AI_JOURNEY_SUMMARY;

  const nextStudent: Student = { ...baseStudent, summary };

  await rest(
    "/rest/v1/student_records?on_conflict=student_id",
    {
      method: "POST",
      body: {
        ...existingRecord,
        updated_at: nowIso,
        student: nextStudent,
      },
      prefer: "resolution=merge-duplicates,return=representation",
    }
  );

  await rest(
    `/rest/v1/auth_accounts?id=eq.${encodeURIComponent(studentAccount.id)}`,
    {
      method: "PATCH",
      body: { parent_pin: STUDENT_PIN },
      prefer: "return=representation",
    }
  );

  const parentKey = PARENT_USERNAME.toLowerCase();
  const parentRows = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&username_key=eq.${encodeURIComponent(
      parentKey
    )}`
  );
  const existingParent = parentRows[0];
  if (existingParent && existingParent.role !== "parent") {
    throw new Error(
      `Tên đăng nhập ${PARENT_USERNAME} đang thuộc tài khoản ${existingParent.role}, không ghi đè.`
    );
  }

  const childLink: LinkedChild = {
    studentId,
    className: DEFAULT_CLASS_ID,
    displayName: existing.fullName,
    linkedAt: nowIso,
  };
  const otherChildren = asLinkedChildren(existingParent?.linked_children).filter(
    (child) => child.studentId !== studentId
  );
  const linkedChildren = [...otherChildren, childLink].slice(-3);

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(PARENT_PASSWORD, salt);

  let parentAction: "created" | "updated";
  let parentAccount: AccountRow;
  if (!existingParent) {
    const row: AccountRow = {
      id: crypto.randomUUID(),
      full_name: PARENT_FULL_NAME,
      role: "parent",
      username: PARENT_USERNAME,
      username_key: parentKey,
      password_hash: passwordHash,
      salt,
      created_at: nowIso,
      class_name: null,
      parent_pin: null,
      linked_children: linkedChildren,
      homeroom_teacher_username: null,
    };
    const inserted = await rest<AccountRow[]>("/rest/v1/auth_accounts", {
      method: "POST",
      body: row,
      prefer: "return=representation",
    });
    parentAccount = inserted[0];
    parentAction = "created";
  } else {
    const updated = await rest<AccountRow[]>(
      `/rest/v1/auth_accounts?id=eq.${encodeURIComponent(existingParent.id)}`,
      {
        method: "PATCH",
        body: {
          role: "parent",
          full_name: existingParent.full_name || PARENT_FULL_NAME,
          password_hash: passwordHash,
          salt,
          linked_children: linkedChildren,
        },
        prefer: "return=representation",
      }
    );
    parentAccount = updated[0];
    parentAction = "updated";
  }

  const verifyRecords = await rest<StudentRecordRow[]>(
    `/rest/v1/student_records?select=*&student_id=eq.${encodeURIComponent(
      studentId
    )}`
  );
  const verifiedStudent = verifyRecords[0]?.student;
  const verifyStudentAccount = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&id=eq.${encodeURIComponent(
      studentAccount.id
    )}`
  );
  const verifyParentAccount = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&id=eq.${encodeURIComponent(
      parentAccount.id
    )}`
  );
  const verifiedParent = verifyParentAccount[0];
  if (!verifiedStudent || !verifiedParent) {
    throw new Error("Không đọc lại được dữ liệu sau khi ghi Supabase.");
  }

  const parentPasswordOk =
    Buffer.from(hashPassword(PARENT_PASSWORD, verifiedParent.salt), "hex").equals(
      Buffer.from(verifiedParent.password_hash, "hex")
    );
  const studentPasswordOk =
    Buffer.from(
      hashPassword(STUDENT_PASSWORD, verifyStudentAccount[0].salt),
      "hex"
    ).equals(Buffer.from(verifyStudentAccount[0].password_hash, "hex"));

  return {
    student: {
      id: verifiedStudent.id,
      fullName: verifiedStudent.fullName,
      currentStep: verifiedStudent.currentStep,
      completedSteps: verifiedStudent.completedSteps,
      shareWithParent: verifiedStudent.shareWithParent,
      parentPin: verifyStudentAccount[0].parent_pin,
      passwordVerified: studentPasswordOk,
      commitment: {
        chosenOption: verifiedStudent.commitment.chosenOption,
        studentConfirmedAt: verifiedStudent.commitment.studentConfirmedAt,
        deadlineDate: verifiedStudent.commitment.deadlineDate,
        actionPlanCount: verifiedStudent.commitment.actionPlan.length,
      },
      summary: verifiedStudent.summary
        ? {
            generatedAt: verifiedStudent.summary.generatedAt,
            sentToTeacherAt: verifiedStudent.summary.sentToTeacherAt,
            sentToParentAt: verifiedStudent.summary.sentToParentAt,
            holland: verifiedStudent.summary.selfProfile.holland,
            mbti: verifiedStudent.summary.selfProfile.mbti,
            sections: Object.keys(verifiedStudent.summary.steps),
            aiInteractionLength:
              verifiedStudent.summary.aiInteraction.length,
          }
        : null,
    },
    parent: {
      action: parentAction,
      id: verifiedParent.id,
      fullName: verifiedParent.full_name,
      username: verifiedParent.username,
      role: verifiedParent.role,
      passwordVerified: parentPasswordOk,
      linkedChildren: asLinkedChildren(verifiedParent.linked_children).map(
        (child) => ({
          studentId: child.studentId,
          displayName: child.displayName,
          className: child.className,
        })
      ),
    },
    recordUpdatedAt: verifyRecords[0]?.updated_at ?? nowIso,
  };
}

export const runFinalize = main;

const invokedPath =
  typeof process !== "undefined" && process.argv ? process.argv[1] ?? "" : "";
if (invokedPath.includes("finalize-tran-phuoc-thinh")) {
  main()
    .then((report) => {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(
        `\n[finalize-tran-phuoc-thinh] ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      process.exitCode = 1;
    });
}
