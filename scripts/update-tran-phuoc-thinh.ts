/**
 * Cập nhật hồ sơ Trần Phước Thịnh theo yêu cầu mới (idempotent):
 * 1. Hạn CHỐT đổi từ 19/11/2026 sang 19/12/2026.
 * 2. Bổ sung câu trả lời tình huống "Một ngày học tập ở bậc THPT công lập"
 *    (scenarioReflections + nhật ký).
 * 3. Chỉ giữ phương án "Trường THPT Phan Châu Trinh" trong bước LỌC; bỏ
 *    phương án "THPT công lập"; cả 2 tiêu chí đều Đáp ứng.
 * 4. Biên soạn lại Hồ sơ tổng hợp 6 phần + bản tổng hợp tổng thể AI
 *    (aiNarrative), gửi tới giáo viên và phụ huynh.
 * 5. Tăng syncRevision để mọi thiết bị nhận bản mới nhất.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildStudentSummary } from "../src/utils/studentSummary";
import { DEFAULT_CLASS_ID } from "../src/data/schoolClasses";
import type {
  Experience,
  JournalEntry,
  JourneyStep,
  LinkedChild,
  ScenarioReflection,
  Student,
} from "../src/types";

const PROJECT_DIR = path.resolve(__dirname, "..");
const STUDENT_USERNAME = "TranPhuocThinh918";
const STUDENT_PIN = "2802";
const PARENT_USERNAME = "PHTranPhuocThinh";
const PARENT_PASSWORD = "280212";
const PARENT_FULL_NAME = "Phụ huynh Trần Phước Thịnh";
const DEADLINE_DATE = "2026-12-19";
const CHOSEN_TITLE = "Trường THPT Phan Châu Trinh";

const SCENARIO_REFLECTION =
  "Em thấy khá hào hứng vì được học tập trung nhiều môn văn hóa và có cơ hội rèn luyện sâu hơn cho định hướng vào Trường THPT Phan Châu Trinh. Ở buổi sáng nhiều tiết liên tiếp, em sẽ chú ý ghi chép ý chính và giữ nhịp tập trung; buổi chiều em chia nhỏ thời gian làm bài tập nhóm, ôn đề cương từng môn và nghỉ giải lao hợp lí để giữ sức khỏe ổn định, không bị quá tải.";

// Bản tổng hợp tổng thể do AI biên soạn từ toàn bộ dữ liệu hành trình.
const AI_NARRATIVE = [
  "Trần Phước Thịnh (Lớp 9) đã hoàn thành đủ 5 bước THU - LỌC - THỬ - CHỐT - ĐỒNG HÀNH và ghi nhận Phiếu đồng hành lúc 13:02 02/12/2026.",
  "Về soi chiếu bản thân, em tự nhận: “Em cảm thấy mình học khá ổn ở các môn văn hóa.”; giáo viên chưa ghi lưu ý riêng trong hồ sơ. Bài trắc nghiệm 20 câu hoàn thành lúc 10:10 02/12/2026 cho mã Holland CIA — Nghiệp vụ 4 điểm, Nghiên cứu 3 điểm, Nghệ thuật 3 điểm — cùng xu hướng MBTI ENFP (E 100% · N 67% · F 100% · P 67%), gợi ý môi trường học tập ngăn nắp, có quy trình rõ ràng nhưng vẫn cần không gian sáng tạo.",
  "Điều kiện thực tế của em: gần nhà; tài chính gia đình ổn định, vừa phải; sức khỏe ổn định; không có điều kiện khác.",
  "Ở bước LỌC, em đặt hai tiêu chí “gần nhà” và “vừa sức học”, đối chiếu và giữ lại duy nhất Trường THPT Phan Châu Trinh: cả hai tiêu chí đều Đáp ứng nên em xác nhận đây là phương án ĐỦ TỐT; phương án “THPT công lập” đã được bỏ khỏi danh sách đánh giá.",
  "Ở bước THỬ, em trả lời tình huống “Một ngày học tập ở bậc THPT công lập”: “" +
    SCENARIO_REFLECTION +
    "”. Em cũng đăng kí 2 hoạt động trải nghiệm (Giao lưu cùng anh chị của cơ sở đào tạo nghề; Tham gia tập luyện với đội văn nghệ và CLB nhạc cụ) và ghi nhật ký cảm nhận sau trải nghiệm.",
  "Ở bước CHỐT, em chọn Trường THPT Phan Châu Trinh với hạn chốt 19/12/2026, kèm lá thư gửi chính mình và phần chuẩn bị tâm thế cho các tình huống khó (pre-mortem). Ở bước ĐỒNG HÀNH, em lập kế hoạch ngắn hạn gồm 4 việc trước 15/12/2026: rà soát kiến thức nền tảng và lập bảng theo dõi tiến độ; luyện đề theo chuyên đề và ghi lại lỗi sai; tổng hợp điểm mạnh – điểm cần củng cố, thống nhất với bố mẹ phương án dự phòng; chốt bản tự đánh giá tiến độ đầu tiên.",
  "Tự đánh giá hiện tại: Hiểu bản thân Khá rõ nét; Hiểu các lộ trình Khá rõ nét; Thu hẹp phương án Vững vàng; Quyết định đúng hạn Khá rõ nét; Đồng hành & hành động Khá rõ nét.",
  "Phiếu đồng hành đã được học sinh ghi nhận điện tử. Phụ huynh và giáo viên nên đồng hành bằng cách nhắc nhẹ nhịp học, giữ sức khỏe, theo dõi tiến độ 4 việc ngắn hạn và trao đổi thêm về trải nghiệm một ngày học THPT công lập so với lựa chọn Trường THPT Phan Châu Trinh.",
].join(" ");

// Chỉ cần các trường được buildStudentSummary dùng để biên soạn phần THỬ.
const SUMMARY_EXPERIENCES: Experience[] = [
  {
    id: "try-2",
    title: "Giao lưu cùng anh chị của cơ sở đào tạo nghề",
    activityType: "Giao lưu người làm nghề",
    dateLabel: "Theo lịch của cơ sở đào tạo",
    location: "Cơ sở giáo dục nghề nghiệp liên kết",
    description: "",
    audience: "vocational",
  },
  {
    id: "try-5",
    title: "Tham gia tập luyện với đội văn nghệ và CLB nhạc cụ",
    activityType: "Văn nghệ – CLB nhạc cụ",
    dateLabel: "Theo lịch sinh hoạt CLB của trường",
    location: "Trường THPT",
    description: "",
    audience: "thpt",
  },
];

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

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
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
  const existing = existingRecord.student;
  const dateToday = todayIso();

  const completedSet = new Set<JourneyStep>(existing.completedSteps ?? []);
  (["THU", "LỌC", "THỬ", "CHỐT", "CAM KẾT"] as JourneyStep[]).forEach((step) =>
    completedSet.add(step)
  );

  const criterionId = (label: string) =>
    existing.criteria.find(
      (c) => c.label.trim().toLowerCase() === label.toLowerCase()
    )?.id;

  const optionEvaluations: Record<string, "Đáp ứng"> = {};
  for (const label of ["gần nhà", "vừa sức học"]) {
    const id = criterionId(label);
    if (id) optionEvaluations[id] = "Đáp ứng";
  }

  // Chỉ giữ phương án Trường THPT Phan Châu Trinh trong bước LỌC.
  const consideredOptions = existing.consideredOptions
    .filter(
      (option) =>
        option.id !== "opt-huong-1-thpt-cong-lap" &&
        option.title.trim() !== "THPT công lập"
    )
    .map((option) =>
      option.title.trim() === CHOSEN_TITLE
        ? {
            ...option,
            status: "Đã chọn" as const,
            evaluations: { ...option.evaluations, ...optionEvaluations },
          }
        : option
    );

  const scenarioReflections: ScenarioReflection[] = [
    ...(existing.scenarioReflections ?? []).filter(
      (item) =>
        item.pathwayId !== "pw-thpt-cong" ||
        item.reflection.trim() !== SCENARIO_REFLECTION
    ),
    {
      id: `sr-thpt-cong-${dateToday}`,
      pathwayId: "pw-thpt-cong",
      pathwayTitle: "THPT công lập",
      chosenPathLabels: [],
      reflection: SCENARIO_REFLECTION,
      date: dateToday,
    },
  ];

  const journalEntry: JournalEntry = {
    id: `j-sc-thpt-cong-${dateToday}`,
    date: dateToday,
    step: "THỬ",
    pathwayId: "pw-thpt-cong",
    pathwayTitle: "THPT công lập",
    activityType: "Bài tập tình huống nghề",
    content: `[Thử một ngày theo lộ trình – THPT công lập] ${SCENARIO_REFLECTION}`,
  };
  const journal = [
    journalEntry,
    ...(existing.journal ?? []).filter(
      (entry) =>
        entry.id !== journalEntry.id &&
        !(entry.step === "THỬ" && entry.content === journalEntry.content)
    ),
  ];

  const baseStudent: Student = {
    ...existing,
    currentStep: "CAM KẾT",
    shareWithParent: true,
    completedSteps: Array.from(completedSet),
    consideredOptions,
    scenarioReflections,
    journal,
    commitment: {
      ...existing.commitment,
      chosenOption: CHOSEN_TITLE,
      deadlineDate: DEADLINE_DATE,
      studentConfirmedAt:
        existing.commitment.studentConfirmedAt ??
        `${String(now.getHours()).padStart(2, "0")}:${String(
          now.getMinutes()
        ).padStart(2, "0")} ${String(now.getDate()).padStart(2, "0")}/${String(
          now.getMonth() + 1
        ).padStart(2, "0")}/${now.getFullYear()}`,
    },
    summary: undefined,
  };

  const summary = buildStudentSummary(
    baseStudent,
    [],
    SUMMARY_EXPERIENCES
  );
  summary.aiNarrative = AI_NARRATIVE;
  summary.sentToTeacherAt = summary.generatedAt;
  summary.sentToParentAt = summary.generatedAt;

  const nextStudent: Student = {
    ...baseStudent,
    summary,
    syncRevision: (typeof existing.syncRevision === "number"
      ? existing.syncRevision
      : 0) + 1,
  };

  await rest("/rest/v1/student_records?on_conflict=student_id", {
    method: "POST",
    body: {
      ...existingRecord,
      updated_at: nowIso,
      student: nextStudent,
    },
    prefer: "resolution=merge-duplicates,return=representation",
  });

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
  const linkedChildren = [
    ...asLinkedChildren(existingParent?.linked_children).filter(
      (child) => child.studentId !== studentId
    ),
    childLink,
  ].slice(-3);

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(PARENT_PASSWORD, salt);

  if (!existingParent) {
    await rest("/rest/v1/auth_accounts", {
      method: "POST",
      body: {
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
      },
      prefer: "return=representation",
    });
  } else {
    await rest(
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
  }

  const verifyRecords = await rest<StudentRecordRow[]>(
    `/rest/v1/student_records?select=*&student_id=eq.${encodeURIComponent(
      studentId
    )}`
  );
  const verifiedStudent = verifyRecords[0]?.student;
  const verifyStudentAccount = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&username_key=eq.${encodeURIComponent(
      studentKey
    )}`
  );
  const verifyParent = (
    await rest<AccountRow[]>(
      `/rest/v1/auth_accounts?select=*&username_key=eq.${encodeURIComponent(
        parentKey
      )}`
    )
  )[0];
  const verifyTeacher = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&username_key=eq.cothuy912`
  );
  if (!verifiedStudent || !verifyParent) {
    throw new Error("Không đọc lại được dữ liệu sau khi ghi Supabase.");
  }

  const report = {
    student: {
      id: verifiedStudent.id,
      fullName: verifiedStudent.fullName,
      currentStep: verifiedStudent.currentStep,
      completedSteps: verifiedStudent.completedSteps,
      syncRevision: verifiedStudent.syncRevision,
      shareWithParent: verifiedStudent.shareWithParent,
      parentPin: verifyStudentAccount[0]?.parent_pin,
      deadlineDate: verifiedStudent.commitment.deadlineDate,
      chosenOption: verifiedStudent.commitment.chosenOption,
      studentConfirmedAt: verifiedStudent.commitment.studentConfirmedAt,
      options: verifiedStudent.consideredOptions.map((option) => ({
        id: option.id,
        title: option.title,
        status: option.status,
        evaluations: option.evaluations,
      })),
      scenarioReflections: verifiedStudent.scenarioReflections,
      journalEntries: verifiedStudent.journal.map((entry) => ({
        id: entry.id,
        step: entry.step,
        activityType: entry.activityType,
        has3Q: Boolean(entry.reflection3Q),
      })),
      summary: verifiedStudent.summary
        ? {
            generatedAt: verifiedStudent.summary.generatedAt,
            sentToParentAt: verifiedStudent.summary.sentToParentAt,
            chot: verifiedStudent.summary.steps.chot,
            camKet: verifiedStudent.summary.steps.camKet,
            thuTry: verifiedStudent.summary.steps.thuTry,
            tryScenarioCount:
              verifiedStudent.summary.steps.tryDetails?.scenarioReflections
                .length ?? 0,
            aiNarrativeLength:
              verifiedStudent.summary.aiNarrative?.length ?? 0,
            readiness: verifiedStudent.summary.readiness,
          }
        : null,
    },
    parent: {
      id: verifyParent.id,
      username: verifyParent.username,
      role: verifyParent.role,
      linkedChildren: asLinkedChildren(verifyParent.linked_children),
    },
    teacher: verifyTeacher[0]
      ? { username: verifyTeacher[0].username, role: verifyTeacher[0].role }
      : null,
    recordUpdatedAt: verifyRecords[0]?.updated_at ?? nowIso,
  };

  fs.writeFileSync(
    path.join(PROJECT_DIR, "scripts", "_verify-thinh.json"),
    JSON.stringify(report, null, 2)
  );
  return report;
}

export const runUpdate = main;

const invokedPath =
  typeof process !== "undefined" && process.argv ? process.argv[1] ?? "" : "";
if (invokedPath.includes("update-tran-phuoc-thinh")) {
  main()
    .then((report) => {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(
        `\n[update-tran-phuoc-thinh] ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      process.exitCode = 1;
    });
}
