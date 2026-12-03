import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import type { AIModerationLog, Student } from "../types.ts";
import { allStepsCompleted } from "../utils/studentSummary.ts";

const dataDirectory = await mkdtemp(
  path.join(os.tmpdir(), "la-ban-notifications-")
);
const originalDataDirectory = process.env.DATA_DIR;
const originalSupabaseUrl = process.env.SUPABASE_URL;
const originalSupabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
process.env.DATA_DIR = dataDirectory;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { getDatabase } = await import("./db.ts");
const {
  isJourneyComplete,
  notifyEditedAIResponse,
  notifyJourneyCompletion,
  runScheduledNotificationChecks,
  vietnamDate,
} = await import("./notifications.ts");

const today = vietnamDate();
const tomorrowDate = new Date(`${today}T00:00:00.000Z`);
tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
const tomorrow = tomorrowDate.toISOString().slice(0, 10);
const studentId = "acc:student-1";
const parentId = "parent-1";

const student = {
  id: studentId,
  fullName: "Học sinh kiểm thử",
  currentStep: "CHỐT",
  completedSteps: ["THU", "LỌC", "THỬ", "CHỐT"],
  signals: {
    hasSensitiveAlert: true,
    changeOptionCount: 0,
    addedAfterCommit: false,
    abandonedCommitStep: false,
    hesitancyPhrasesCount: 0,
    recentPhrases: [],
  },
  commitment: {
    chosenOption: "Phương án thử",
    reasonInOwnWords: "",
    deadlineDate: today,
    studentConfirmedAt: null,
    actionPlan: [
      {
        id: "task-1",
        title: "Việc cần làm hôm nay",
        dueDate: today,
        done: false,
      },
    ],
  },
} as unknown as Student;

before(async () => {
  const db = getDatabase();
  await db.upsert(
    "auth_accounts",
    [
      {
        id: "teacher-1",
        role: "teacher",
        username: "teacher",
        username_key: "teacher",
        full_name: "Giáo viên kiểm thử",
        password_hash: "",
        salt: "",
        created_at: new Date().toISOString(),
      },
      {
        id: "student-1",
        role: "student",
        username: "student",
        username_key: "student",
        full_name: student.fullName,
        password_hash: "",
        salt: "",
        created_at: new Date().toISOString(),
      },
      {
        id: parentId,
        role: "parent",
        username: "parent",
        username_key: "parent",
        full_name: "Phụ huynh kiểm thử",
        password_hash: "",
        salt: "",
        created_at: new Date().toISOString(),
        linked_children: [
          { studentId, className: "9", displayName: student.fullName },
        ],
      },
    ],
    "id"
  );
  await db.upsert(
    "student_records",
    [
      {
        student_id: studentId,
        account_id: "student-1",
        full_name: student.fullName,
        class_name: "9",
        teacher_username: "teacher",
        updated_at: new Date().toISOString(),
        student,
      },
    ],
    "student_id"
  );
  await db.upsert(
    "ai_messages",
    [
      {
        id: "ai-message-1",
        student_id: studentId,
        payload: {
          id: "ai-message-1",
          studentId,
          studentName: student.fullName,
          status: "chờ duyệt",
          createdAt: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      },
    ],
    "id"
  );
  await db.upsert(
    "meetings",
    [
      {
        id: "meeting-today",
        student_id: studentId,
        payload: {
          id: "meeting-today",
          studentId,
          studentName: student.fullName,
          dateTime: `${today} 15:30`,
          locationOrChannel: "Phòng họp",
          parentInvited: true,
          status: "Đã lên lịch",
          keyPoints: "Trao đổi kế hoạch",
          agreedChoice: "",
        },
        updated_at: new Date().toISOString(),
      },
      {
        id: "meeting-tomorrow",
        student_id: studentId,
        payload: {
          id: "meeting-tomorrow",
          studentId,
          studentName: student.fullName,
          dateTime: `${tomorrow} 09:00`,
          locationOrChannel: "Phòng họp",
          parentInvited: true,
          status: "Đã lên lịch",
          keyPoints: "Chuẩn bị nội dung",
          agreedChoice: "",
        },
        updated_at: new Date().toISOString(),
      },
    ],
    "id"
  );
});

after(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
  if (originalDataDirectory === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDirectory;
  if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = originalSupabaseUrl;
  if (originalSupabaseServiceRoleKey === undefined) {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  } else {
    process.env.SUPABASE_SERVICE_ROLE_KEY = originalSupabaseServiceRoleKey;
  }
});

test("uses the Vietnam calendar day and recognizes the plan-ready fifth step", () => {
  const planReadyStudent = {
    ...student,
    commitment: {
      ...student.commitment,
      reasonInOwnWords: "Lý do thử",
    },
  } as Student;
  assert.equal(vietnamDate(new Date("2026-12-03T17:30:00.000Z")), "2026-12-04");
  assert.equal(isJourneyComplete(planReadyStudent), true);
  assert.equal(allStepsCompleted(planReadyStudent), true);
  const markerWithoutPlan = {
    ...student,
    completedSteps: [...(student.completedSteps ?? []), "CAM KẾT"],
  } as Student;
  assert.equal(isJourneyComplete(markerWithoutPlan), false);
  assert.equal(allStepsCompleted(markerWithoutPlan), false);
  assert.equal(
    isJourneyComplete({
      ...student,
      commitment: {
        ...student.commitment,
        reasonInOwnWords: "Lý do thử",
      },
      completedSteps: ["THU", "LỌC", "THỬ"],
    }),
    false
  );
});

test("creates today's role notifications once per date, event and record", async () => {
  const created = await runScheduledNotificationChecks();
  assert.equal(created, 6);
  assert.equal(await runScheduledNotificationChecks(), 0);

  const db = getDatabase();
  const teacherNotifications = await db.selectWhere<{ event_type: string }>(
    "notifications",
    "user_id",
    "teacher-1"
  );
  const parentNotifications = await db.selectWhere<{ event_type: string }>(
    "notifications",
    "user_id",
    parentId
  );
  const studentNotifications = await db.selectWhere<{ event_type: string }>(
    "notifications",
    "user_id",
    "student-1"
  );
  assert.deepEqual(
    teacherNotifications.map((row) => row.event_type).sort(),
    [
      "teacher_ai_review",
      "teacher_attention",
      "teacher_meeting_today",
    ].sort()
  );
  assert.deepEqual(
    parentNotifications.map((row) => row.event_type),
    ["parent_meeting_tomorrow"]
  );
  assert.deepEqual(
    studentNotifications.map((row) => row.event_type).sort(),
    ["student_action_due", "student_deadline_today"].sort()
  );
});

test("ignores concurrent duplicate insertions atomically", async () => {
  const db = getDatabase();
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      db.insertIgnoreDuplicates(
        "notification_dedupe_test",
        [{ dedupe_key: "same-event", attempt: index }],
        "dedupe_key"
      )
    )
  );
  assert.equal(results.flat().length, 1);
});

test("notifies linked parents on completion and students after an AI edit", async () => {
  const completedStudent = {
    ...student,
    commitment: {
      ...student.commitment,
      reasonInOwnWords: "Lý do thử",
    },
    completedSteps: [...(student.completedSteps ?? []), "CAM KẾT"],
  } as Student;
  await notifyJourneyCompletion(completedStudent, student);
  await notifyJourneyCompletion(completedStudent, student);

  const moderationLog: AIModerationLog = {
    id: "log-ai-message-1",
    messageId: "ai-message-1",
    studentId,
    studentName: student.fullName,
    action: "giáo viên đã sửa",
    actor: "Giáo viên",
    timestamp: new Date().toISOString(),
    studentText: "Câu hỏi",
    originalReply: "Phản hồi cũ",
    editedReply: "Phản hồi đã chỉnh sửa",
  };
  await notifyEditedAIResponse(moderationLog);
  await notifyEditedAIResponse(moderationLog);

  const db = getDatabase();
  const parentNotifications = await db.selectWhere<{ event_type: string }>(
    "notifications",
    "user_id",
    parentId
  );
  const studentNotifications = await db.selectWhere<{ event_type: string }>(
    "notifications",
    "user_id",
    "student-1"
  );
  assert.equal(
    parentNotifications.filter(
      (row) => row.event_type === "parent_journey_complete"
    ).length,
    1
  );
  assert.equal(
    studentNotifications.filter(
      (row) => row.event_type === "student_ai_updated"
    ).length,
    1
  );
});
