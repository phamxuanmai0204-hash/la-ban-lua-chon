/**
 * Nạp/merge hồ sơ học tập cho tài khoản học sinh Trần Phước Thịnh
 * (TranPhuocThinh918 / 280212) vào Supabase.
 *
 * Idempotent: tìm tài khoản theo username_key; nếu có thì giữ id, tên đăng nhập,
 * PIN phụ huynh, liên kết phụ huynh và chỉ cập nhật họ tên, mật khẩu, hồ sơ.
 * Chạy được bằng Node thuần (fetch + node:crypto), không cần @supabase/supabase-js.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createStudentProfile } from "../src/data/mockData";
import {
  INTEREST_QUIZ_QUESTIONS,
  buildFallbackInterestAnalysis,
  buildInterestQuizResult,
  evaluateInterestQuiz,
} from "../src/data/interestQuiz";
import { DEFAULT_CLASS_ID } from "../src/data/schoolClasses";
import type {
  ActionTask,
  Criterion,
  InterestQuizAnswer,
  JournalEntry,
  OptionEvaluation,
  Student,
} from "../src/types";

const PROJECT_DIR = path.resolve(__dirname, "..");
const FULL_NAME = "Trần Phước Thịnh";
const USERNAME = "TranPhuocThinh918";
const PASSWORD = "280212";
const TEACHER_USERNAME = "CoThuy912";

// Đáp án 20 câu Holland/MBTI theo đúng thứ tự câu hỏi của ứng dụng.
const ANSWER_KEYS: ("A" | "B")[] = [
  "B", "A", "A", "B", "B", "B", "B", "B", "A", "A",
  "B", "A", "A", "B", "A", "B", "B", "B", "A", "A",
];

const LETTER =
  "Hôm nay mình chọn trường THPT PCT vì mình đã biết bản thân muốn gì. Nếu một lục nào đó mình dao động, mình sẽ tự nhắc rằng chính hôm nay mình đã hiểu rõ bản thân và không dao động nữa.";

const PRE_MORTEM =
  "Nếu quá trình ôn thi vào lớp 10 gặp áp lực hoặc điểm thi thử có lúc chưa như kỳ vọng, em có thể dễ dao động và lo lắng liệu lựa chọn Trường THPT Phan Châu Trinh có quá sức với mình không. Khi đó, em sẽ bình tĩnh rà soát lại các môn thế mạnh, trao đổi thẳng thắn với gia đình và thầy cô để điều chỉnh cách ôn tập kịp thời, đồng thời chuẩn bị thêm phương án dự phòng phù hợp với năng lực và điều kiện gia đình thay vì hoảng loạn hay bỏ cuộc giữa chừng.";

const ACTION_TASKS: ActionTask[] = [
  {
    id: "t-2026-12-06",
    title:
      "Rà soát toàn bộ kiến thức nền tảng và các chuyên đề còn yếu ở các môn văn hóa trọng tâm; lập bảng theo dõi tiến độ học tập hằng ngày kết hợp giữ giờ ngủ nghỉ khoa học, đảm bảo sức khỏe ổn định và thuận tiện đi học gần nhà.",
    dueDate: "2026-12-06",
    done: false,
  },
  {
    id: "t-2026-12-11",
    title:
      "Luyện giải bài tập và đề kiểm tra theo từng chuyên đề ở các môn văn hóa, ghi chép lại các lỗi sai thường gặp để tự rút kinh nghiệm và trao đổi với thầy cô hoặc gia đình khi cần hỗ trợ.",
    dueDate: "2026-12-11",
    done: false,
  },
  {
    id: "t-2026-12-14",
    title:
      "Tổng hợp lại toàn bộ điểm mạnh, điểm còn cần củng cố sau 2 tuần luyện tập; trao đổi với bố mẹ để thống nhất cách duy trì nhịp học tập và phương án dự phòng phù hợp với năng lực cùng điều kiện gia đình.",
    dueDate: "2026-12-14",
    done: false,
  },
  {
    id: "t-2026-12-15",
    title:
      "Chốt bản tự đánh giá tiến độ đầu tiên của kế hoạch ngắn hạn và sẵn sàng bước sang giai đoạn ôn luyện tiếp theo với tâm thế chủ động, vững vàng.",
    dueDate: "2026-12-15",
    done: false,
  },
];

const CRITERIA: Criterion[] = [
  { id: "criterion-gan-nha", label: "gần nhà" },
  { id: "criterion-vua-suc-hoc", label: "vừa sức học" },
];

const EVALUATIONS = {
  [CRITERIA[0].id]: "Đáp ứng",
  [CRITERIA[1].id]: "Đáp ứng",
} as OptionEvaluation["evaluations"];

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

function verifyPassword(password: string, salt: string, expected: string): boolean {
  const candidate = Buffer.from(hashPassword(password, salt), "hex");
  const target = Buffer.from(expected, "hex");
  return (
    candidate.length === target.length && crypto.timingSafeEqual(candidate, target)
  );
}

function buildInterestAnswers(): InterestQuizAnswer[] {
  if (ANSWER_KEYS.length !== INTEREST_QUIZ_QUESTIONS.length) {
    throw new Error("Số đáp án không khớp số câu hỏi Holland.");
  }
  return INTEREST_QUIZ_QUESTIONS.map((question, index) => {
    const choice = ANSWER_KEYS[index];
    const option = question.options.find((item) => item.key === choice);
    if (!option) {
      throw new Error(`Câu ${index + 1} không có lựa chọn ${choice}.`);
    }
    return { questionId: question.id, choice, tag: option.tag };
  });
}

function buildStudent(existing: Student | undefined, studentId: string): Student {
  const answers = buildInterestAnswers();
  const evaluation = evaluateInterestQuiz(answers);
  const analysis = buildFallbackInterestAnalysis(evaluation, answers);
  const quizResult = buildInterestQuizResult(answers, analysis);

  const base = createStudentProfile(studentId, FULL_NAME, DEFAULT_CLASS_ID);
  const previous = existing ?? base;
  const previousCommitment = previous.commitment ?? base.commitment;
  const confirmedAt = previousCommitment.studentConfirmedAt ?? null;

  // Ứng dụng chỉ đánh dấu CHỐT hoàn tất sau khi học sinh kí xác nhận điện tử
  // (handleStudentConfirmSlip). Dữ liệu đã nhập chưa có mốc xác nhận nên giữ
  // CHỐT là bước hiện tại, không tự tạo chữ kí.
  const completedSteps: Student["completedSteps"] = confirmedAt
    ? ["THU", "LỌC", "THỬ", "CHỐT", "CAM KẾT"]
    : ["THU", "LỌC", "THỬ"];

  const consideredOptions: OptionEvaluation[] = [
    {
      id: "opt-huong-1-thpt-cong-lap",
      pathwayId: "pw-thpt-cong",
      title: "THPT công lập",
      status: "Đang cân nhắc",
      evaluations: { ...EVALUATIONS },
    },
    {
      id: "opt-truong-thpt-phan-chau-trinh",
      pathwayId: "custom",
      title: "Trường THPT Phan Châu Trinh",
      status: "Đã chọn",
      evaluations: { ...EVALUATIONS },
    },
  ];

  const today = new Date().toISOString().slice(0, 10);
  const tryEntry: JournalEntry = {
    id: "j-thu-cam-nhan-trai-nghiem",
    date: today,
    step: "THỬ",
    pathwayId: "pw-thpt-cong",
    pathwayTitle: "THPT công lập",
    activityType: "Cảm nhận sau trải nghiệm",
    content: "Em cảm thấy hào hứng",
  };
  const journal = [
    tryEntry,
    ...(previous.journal ?? []).filter((entry) => entry.id !== tryEntry.id),
  ];

  const student: Student = {
    ...base,
    ...previous,
    id: studentId,
    fullName: FULL_NAME,
    className: DEFAULT_CLASS_ID,
    currentStep: confirmedAt ? "CAM KẾT" : "CHỐT",
    completedSteps,
    profile: {
      ...base.profile,
      ...(previous.profile ?? {}),
      abilitiesStudentSelf:
        "Em cảm thấy mình học khá ổn ở các môn văn hóa.",
      conditions: {
        commuteDistance: "gần nhà",
        familyFinance: "ổn định, vừa phải",
        healthNote: "Ổn định",
        otherConditions: "Không có",
      },
      interestQuiz: quizResult,
      hollandSelectedIds: quizResult.hollandTop,
      hollandSummaryText: quizResult.summaryText,
    },
    criteria: CRITERIA,
    consideredOptions,
    joinedExperienceIds: previous.joinedExperienceIds ?? [],
    journal,
    scenarioReflections: previous.scenarioReflections ?? [],
    commitment: {
      ...base.commitment,
      ...previousCommitment,
      studentFullName: FULL_NAME,
      className: DEFAULT_CLASS_ID,
      chosenOption: "Trường THPT Phan Châu Trinh",
      reasonInOwnWords: LETTER,
      preMortemNote: PRE_MORTEM,
      actionPlan: ACTION_TASKS,
      deadlineDate: "2026-11-19",
      studentConfirmedAt: confirmedAt,
    },
    assessment: {
      ...base.assessment,
      ...(previous.assessment ?? {}),
      studentSelf: {
        ...base.assessment.studentSelf,
        ...(previous.assessment?.studentSelf ?? {}),
        // 4 mức "Câu 1–4" ánh xạ vào 4 tiêu chí đầu theo thứ tự RUBRIC_CRITERIA;
        // tiêu chí thứ 5 giữ mức mặc định vì dữ liệu gốc không nêu.
        understandingSelf: "Khá rõ nét",
        understandingPathways: "Khá rõ nét",
        narrowingOptions: "Vững vàng",
        decidingOnTime: "Khá rõ nét",
      },
    },
    signals: { ...base.signals, ...(previous.signals ?? {}) },
    summary: undefined,
  };

  return student;
}

async function main(): Promise<Record<string, unknown>> {
  const usernameKey = USERNAME.toLowerCase();
  const accountRows = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&username_key=eq.${encodeURIComponent(
      usernameKey
    )}`
  );

  let account = accountRows[0];
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(PASSWORD, salt);
  let accountAction: "created" | "merged";

  if (!account) {
    const id = crypto.randomUUID();
    const row: AccountRow = {
      id,
      full_name: FULL_NAME,
      role: "student",
      username: USERNAME,
      username_key: usernameKey,
      password_hash: passwordHash,
      salt,
      created_at: new Date().toISOString(),
      class_name: DEFAULT_CLASS_ID,
      parent_pin: String(crypto.randomInt(1000, 10000)),
      linked_children: [],
      homeroom_teacher_username: TEACHER_USERNAME,
    };
    const inserted = await rest<AccountRow[]>("/rest/v1/auth_accounts", {
      method: "POST",
      body: row,
      prefer: "return=representation",
    });
    account = inserted[0];
    accountAction = "created";
  } else {
    if (account.role !== "student") {
      throw new Error(
        `Tên đăng nhập ${USERNAME} đang thuộc tài khoản ${account.role}, không ghi đè.`
      );
    }
    const updated = await rest<AccountRow[]>(
      `/rest/v1/auth_accounts?id=eq.${encodeURIComponent(account.id)}`,
      {
        method: "PATCH",
        body: {
          full_name: FULL_NAME,
          class_name: DEFAULT_CLASS_ID,
          password_hash: passwordHash,
          salt,
          homeroom_teacher_username: account.homeroom_teacher_username || TEACHER_USERNAME,
        },
        prefer: "return=representation",
      }
    );
    account = updated[0];
    accountAction = "merged";
  }

  const studentId = `acc:${account.id}`;
  const recordRows = await rest<StudentRecordRow[]>(
    `/rest/v1/student_records?select=*&student_id=eq.${encodeURIComponent(studentId)}`
  );
  const existingStudent = recordRows[0]?.student;
  const student = buildStudent(existingStudent, studentId);

  const now = new Date().toISOString();
  const record: StudentRecordRow = {
    student_id: studentId,
    account_id: account.id,
    full_name: FULL_NAME,
    class_name: DEFAULT_CLASS_ID,
    teacher_username: TEACHER_USERNAME,
    updated_at: now,
    student,
  };

  await rest("/rest/v1/student_records?on_conflict=student_id", {
    method: "POST",
    body: record,
    prefer: "resolution=merge-duplicates,return=representation",
  });

  // Đọc lại để xác nhận dữ liệu đã nằm trong bảng.
  const verifyAccounts = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=*&id=eq.${encodeURIComponent(account.id)}`
  );
  const verifyRecords = await rest<StudentRecordRow[]>(
    `/rest/v1/student_records?select=*&student_id=eq.${encodeURIComponent(studentId)}`
  );
  const verifiedAccount = verifyAccounts[0];
  const verifiedRecord = verifyRecords[0]?.student;
  if (!verifiedAccount || !verifiedRecord) {
    throw new Error("Không đọc lại được bản ghi sau khi ghi Supabase.");
  }

  const passwordOk = verifyPassword(
    PASSWORD,
    verifiedAccount.salt,
    verifiedAccount.password_hash
  );
  const quiz = verifiedRecord.profile.interestQuiz;
  const levels = verifiedRecord.assessment.studentSelf;

  return {
    accountAction,
    account: {
      id: verifiedAccount.id,
      fullName: verifiedAccount.full_name,
      username: verifiedAccount.username,
      usernameKey: verifiedAccount.username_key,
      role: verifiedAccount.role,
      className: verifiedAccount.class_name,
      parentPin: verifiedAccount.parent_pin,
      homeroomTeacher: verifiedAccount.homeroom_teacher_username,
      passwordVerified: passwordOk,
      parentLinkPreserved: Array.isArray(verifiedAccount.linked_children)
        ? (verifiedAccount.linked_children as unknown[]).length
        : null,
    },
    record: {
      studentId: verifiedRecord.id,
      accountId: recordRows[0]?.account_id ?? account.id,
      teacherUsername: record.teacher_username,
      updatedAt: record.updated_at,
      currentStep: verifiedRecord.currentStep,
      completedSteps: verifiedRecord.completedSteps,
      abilitiesStudentSelf: verifiedRecord.profile.abilitiesStudentSelf,
      conditions: verifiedRecord.profile.conditions,
      interestQuiz: quiz
        ? {
            completedAt: quiz.completedAt,
            answerCount: quiz.answers.length,
            hollandCode: quiz.hollandCode,
            hollandTop: quiz.hollandTop,
            mbtiType: quiz.mbtiType,
            scores: quiz.scores,
            analysisSource: quiz.analysis.source,
            summaryText: quiz.summaryText,
          }
        : null,
      hollandSelectedIds: verifiedRecord.profile.hollandSelectedIds,
      criteria: verifiedRecord.criteria.map((item) => item.label),
      consideredOptions: verifiedRecord.consideredOptions.map((item) => ({
        title: item.title,
        status: item.status,
        evaluations: item.evaluations,
      })),
      journal: verifiedRecord.journal.map((item) => ({
        step: item.step,
        activityType: item.activityType,
        content: item.content,
      })),
      commitment: {
        chosenOption: verifiedRecord.commitment.chosenOption,
        deadlineDate: verifiedRecord.commitment.deadlineDate,
        letterLength: verifiedRecord.commitment.reasonInOwnWords.length,
        preMortemLength: verifiedRecord.commitment.preMortemNote?.length ?? 0,
        actionPlan: verifiedRecord.commitment.actionPlan.map((task) => ({
          dueDate: task.dueDate,
          done: task.done,
          titleLength: task.title.length,
        })),
        studentConfirmedAt: verifiedRecord.commitment.studentConfirmedAt,
        parentConfirmedAt: verifiedRecord.commitment.parentConfirmedAt,
      },
      assessmentStudentSelf: levels,
    },
  };
}

export const runImport = main;

// Chạy trực tiếp bằng tsx/node; khi được require từ Node REPL thì chỉ export.
const invokedPath =
  typeof process !== "undefined" && process.argv ? process.argv[1] ?? "" : "";
if (invokedPath.includes("import-tran-phuoc-thinh")) {
  main()
    .then((report) => {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(
        `\n[import-tran-phuoc-thinh] ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      process.exitCode = 1;
    });
}
