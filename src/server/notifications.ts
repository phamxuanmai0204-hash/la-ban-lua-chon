import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import { sendNotification, setVapidDetails } from "web-push";
import type {
  AIMessage,
  AIModerationLog,
  AppNotification,
  NotificationEventType,
  NotificationRoute,
  Student,
} from "../types.ts";
import type { StoredAccount } from "./stores.ts";
import {
  accountsStore,
  meetingsStore,
  messagesStore,
  moderationLogsStore,
  recordsStore,
  type StoredStudentRecord,
} from "./stores.ts";
import { getDatabase } from "./db.ts";

const TIME_ZONE = "Asia/Ho_Chi_Minh";
const NOTIFICATIONS_TABLE = "notifications";
const SUBSCRIPTIONS_TABLE = "notification_subscriptions";
const JOURNEY_STEPS = ["THU", "LỌC", "THỬ", "CHỐT", "CAM KẾT"] as const;
const DAILY_CHECK_INTERVAL_MS = 5 * 60 * 1000;

interface NotificationRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  event_type: NotificationEventType;
  record_id: string;
  date_key: string;
  dedupe_key: string;
  title: string;
  body: string;
  route: NotificationRoute;
  created_at: string;
  read_at: string | null;
  push_sent_at: string | null;
}

interface SubscriptionRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  user_agent: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface NotificationCandidate {
  userId: string;
  eventType: NotificationEventType;
  recordId: string;
  title: string;
  body: string;
  route: NotificationRoute;
}

interface AuthAccount {
  id: string;
  role: StoredAccount["role"];
  linkedChildren?: StoredAccount["linkedChildren"];
}

type FindAccountByToken = (token: string) => Promise<StoredAccount | null>;

function vietnamDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function dateDifference(left: string, right: string): number {
  return Math.round(
    (Date.parse(`${right}T00:00:00.000Z`) -
      Date.parse(`${left}T00:00:00.000Z`)) /
      86_400_000
  );
}

function meetingDate(dateTime: string): string | null {
  const localDate = dateTime.match(/^(\d{4}-\d{2}-\d{2})(?:\s|T)/)?.[1];
  if (localDate) {
    return Number.isNaN(Date.parse(`${localDate}T00:00:00.000Z`))
      ? null
      : localDate;
  }
  const parsed = new Date(dateTime);
  return Number.isNaN(parsed.getTime()) ? null : vietnamDate(parsed);
}

function meetingTime(dateTime: string): string {
  return dateTime.match(/(?:T|\s)(\d{2}:\d{2})/)?.[1] ?? "";
}

function shortText(value: string, maxLength = 100): string {
  const clean = value.trim().replace(/\s+/g, " ");
  return clean.length <= maxLength
    ? clean
    : `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function isJourneyComplete(student: Student): boolean {
  const completed = new Set(student.completedSteps ?? []);
  const coreStepsComplete = JOURNEY_STEPS.slice(0, 4).every((step) =>
    completed.has(step)
  );
  const planReady = Boolean(
    typeof student.commitment.chosenOption === "string" &&
      student.commitment.chosenOption.trim() &&
      typeof student.commitment.reasonInOwnWords === "string" &&
      student.commitment.reasonInOwnWords.trim() &&
      Array.isArray(student.commitment.actionPlan) &&
      student.commitment.actionPlan.some(
        (task) => typeof task?.title === "string" && task.title.trim()
      )
  );
  return (
    coreStepsComplete &&
    (Boolean(student.commitment.studentConfirmedAt) || planReady)
  );
}

function notificationUrl(
  eventType: NotificationEventType,
  route: NotificationRoute
): string {
  const query = new URLSearchParams({
    notification: eventType,
    section: route.section,
  });
  if (route.studentId) query.set("studentId", route.studentId);
  if (route.recordId) query.set("recordId", route.recordId);
  if (route.focus) query.set("focus", route.focus);
  return `/?${query.toString()}`;
}

function toAppNotification(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    eventType: row.event_type,
    recordId: row.record_id,
    dateKey: row.date_key,
    title: row.title,
    body: row.body,
    route: row.route,
    createdAt: row.created_at,
    readAt: row.read_at,
    pushSentAt: row.push_sent_at,
  };
}

function configuredVapid() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  if (!publicKey || !privateKey) return null;
  const subject =
    (process.env.VAPID_SUBJECT ?? "").trim() ||
    `mailto:${process.env.NOTIFICATION_CONTACT_EMAIL || "admin@example.com"}`;
  return { publicKey, privateKey, subject };
}

function configureWebPush(): boolean {
  const vapid = configuredVapid();
  if (!vapid) return false;
  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  return true;
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length).trim() || null;
}

async function sendPush(row: NotificationRow): Promise<void> {
  if (!configureWebPush()) return;
  const db = getDatabase();
  const subscriptions = await db.selectWhere<SubscriptionRow>(
    SUBSCRIPTIONS_TABLE,
    "user_id",
    row.user_id
  );
  const enabled = subscriptions.filter((subscription) => subscription.enabled);
  let delivered = false;
  const payload = JSON.stringify({
    title: row.title,
    body: row.body,
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: row.dedupe_key,
    data: {
      url: notificationUrl(row.event_type, row.route),
      route: row.route,
      eventType: row.event_type,
    },
  });

  for (const subscription of enabled) {
    try {
      await sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: {
            p256dh: subscription.p256dh,
            auth: subscription.auth_key,
          },
        },
        payload
      );
      delivered = true;
    } catch (error) {
      const statusCode =
        typeof error === "object" &&
        error !== null &&
        "statusCode" in error &&
        typeof error.statusCode === "number"
          ? error.statusCode
          : null;
      if (statusCode === 404 || statusCode === 410) {
        await db.deleteWhere(SUBSCRIPTIONS_TABLE, "id", [subscription.id]);
      } else {
        console.error(
          `[notifications] Push delivery failed for ${subscription.id}:`,
          error
        );
      }
    }
  }

  if (delivered) {
    const sentAt = new Date().toISOString();
    await db.upsert(
      NOTIFICATIONS_TABLE,
      [{ ...row, push_sent_at: sentAt }],
      "id"
    );
  }
}

async function createNotification(
  candidate: NotificationCandidate
): Promise<boolean> {
  const db = getDatabase();
  const dateKey = vietnamDate();
  const dedupeKey = `${candidate.userId}:${dateKey}:${candidate.eventType}:${candidate.recordId}`;
  const row: NotificationRow = {
    id: crypto.randomUUID(),
    user_id: candidate.userId,
    event_type: candidate.eventType,
    record_id: candidate.recordId,
    date_key: dateKey,
    dedupe_key: dedupeKey,
    title: candidate.title,
    body: candidate.body,
    route: candidate.route,
    created_at: new Date().toISOString(),
    read_at: null,
    push_sent_at: null,
  };
  const inserted = await db.insertIgnoreDuplicates(
    NOTIFICATIONS_TABLE,
    [row],
    "dedupe_key"
  );
  if (inserted.length === 0) return false;
  try {
    await sendPush(row);
  } catch (error) {
    console.error(
      `[notifications] In-app notification ${row.id} was saved but push delivery failed:`,
      error
    );
  }
  return true;
}

function studentAccountId(studentId: string): string | null {
  return studentId.startsWith("acc:") ? studentId.slice(4) : null;
}

function linkedParents(
  accounts: AuthAccount[],
  studentId: string
): AuthAccount[] {
  return accounts.filter(
    (account) =>
      account.role === "parent" &&
      (account.linkedChildren ?? []).some(
        (child) => child.studentId === studentId
      )
  );
}

async function notifyParentsOfJourneyCompletion(
  student: Student,
  previousStudent: Student | undefined
): Promise<void> {
  if (!isJourneyComplete(student)) return;
  if (previousStudent && isJourneyComplete(previousStudent)) return;
  const accounts = (await accountsStore.read()) as AuthAccount[];
  const studentId = student.id;
  const parents = linkedParents(accounts, studentId);
  await Promise.all(
    parents.map((parent) =>
      createNotification({
        userId: parent.id,
        eventType: "parent_journey_complete",
        recordId: studentId,
        title: "Con đã hoàn thành lộ trình 5 bước",
        body: `${student.fullName} đã hoàn thành THU - LỌC - THỬ - CHỐT - ĐỒNG HÀNH.`,
        route: {
          section: "commitment",
          studentId,
          recordId: studentId,
        },
      })
    )
  );
}

async function notifyStudentOfTeacherEdit(
  log: AIModerationLog
): Promise<void> {
  const accountId = studentAccountId(log.studentId);
  if (!accountId) return;
  const accounts = await accountsStore.read();
  const studentAccount = accounts.find(
    (account) => account.id === accountId && account.role === "student"
  );
  if (!studentAccount) return;
  await createNotification({
    userId: studentAccount.id,
    eventType: "student_ai_updated",
    recordId: log.messageId,
    title: "Thầy/cô đã điều chỉnh phản hồi AI",
    body: "Mở cuộc trò chuyện để xem phản hồi đã được thầy/cô điều chỉnh.",
    route: {
      section: "ai_chat",
      studentId: log.studentId,
      recordId: log.messageId,
    },
  });
}

async function runDailyChecks(): Promise<number> {
  const accounts = (await accountsStore.read()) as AuthAccount[];
  const [records, messages, meetings] = await Promise.all([
    recordsStore.read(),
    messagesStore.read(),
    meetingsStore.read(),
  ]);
  const teachers = accounts.filter((account) => account.role === "teacher");
  const today = vietnamDate();
  const candidates: NotificationCandidate[] = [];

  for (const message of messages) {
    if (message.status !== "chờ duyệt") continue;
    for (const teacher of teachers) {
      candidates.push({
        userId: teacher.id,
        eventType: "teacher_ai_review",
        recordId: message.id,
        title: "Có phản hồi AI đang chờ duyệt",
        body: `${message.studentName} có phản hồi AI cần thầy/cô xem.`,
        route: {
          section: "ai_queue",
          studentId: message.studentId,
          recordId: message.id,
        },
      });
    }
  }

  for (const record of records) {
    const student = record.student;
    const signals = student.signals;
    const overdue =
      Boolean(student.commitment.deadlineDate) &&
      student.commitment.deadlineDate < today &&
      !student.commitment.studentConfirmedAt;
    const needsAttention = Boolean(
      signals.hasSensitiveAlert ||
        signals.changeOptionCount >= 2 ||
        signals.addedAfterCommit ||
        signals.abandonedCommitStep ||
        overdue
    );
    if (needsAttention) {
      for (const teacher of teachers) {
        candidates.push({
          userId: teacher.id,
          eventType: "teacher_attention",
          recordId: record.studentId,
          title: "Có học sinh cần thầy/cô quan tâm",
          body: `${record.fullName} có dấu hiệu cần thầy/cô theo dõi hôm nay.`,
          route: {
            section: "class",
            studentId: record.studentId,
            recordId: record.studentId,
          },
        });
      }
    }

    const accountId = studentAccountId(record.studentId);
    if (accountId) {
      const studentAccount = accounts.find(
        (account) => account.id === accountId && account.role === "student"
      );
      if (studentAccount) {
        for (const task of student.commitment.actionPlan ?? []) {
          if (!task.done && task.dueDate === today) {
            candidates.push({
              userId: studentAccount.id,
              eventType: "student_action_due",
              recordId: task.id,
              title: "Hôm nay: kế hoạch ngắn hạn",
              body: `Đến ngày thực hiện: ${task.title}`,
              route: {
                section: "commit",
                focus: "plan",
                studentId: record.studentId,
                recordId: task.id,
              },
            });
          }
        }

        const deadline = student.commitment.deadlineDate;
        if (deadline && !isJourneyComplete(student)) {
          const daysUntil = dateDifference(today, deadline);
          if (daysUntil === 0) {
            candidates.push({
              userId: studentAccount.id,
              eventType: "student_deadline_today",
              recordId: record.studentId,
              title: "Hôm nay là hạn CHỐT",
              body: "Mở hành trình để xem lại phương án và hạn CHỐT của em.",
              route: {
                section: "commit",
                focus: "choice",
                studentId: record.studentId,
                recordId: record.studentId,
              },
            });
          } else if (daysUntil === 1 || daysUntil === 3) {
            candidates.push({
              userId: studentAccount.id,
              eventType: "student_deadline_soon",
              recordId: record.studentId,
              title: daysUntil === 1 ? "Ngày mai đến hạn CHỐT" : "Sắp đến hạn CHỐT",
              body: `Hạn CHỐT của em là ${deadline}. Hãy dành thời gian xem lại lựa chọn.`,
              route: {
                section: "commit",
                focus: "choice",
                studentId: record.studentId,
                recordId: record.studentId,
              },
            });
          }
        }
      }
    }
  }

  for (const meeting of meetings) {
    if (meeting.status === "Đã họp") continue;
    const date = meetingDate(meeting.dateTime);
    if (!date) continue;
    const time = meetingTime(meeting.dateTime);
    const details = [time, shortText(meeting.keyPoints)].filter(Boolean).join(" · ");
    const parentAccounts = meeting.parentInvited
      ? linkedParents(accounts, meeting.studentId)
      : [];
    if (date === today) {
      for (const teacher of teachers) {
        candidates.push({
          userId: teacher.id,
          eventType: "teacher_meeting_today",
          recordId: meeting.id,
          title: "Hôm nay có lịch họp ba bên",
          body: `${meeting.studentName}${details ? ` · ${details}` : ""}`,
          route: {
            section: "meetings",
            studentId: meeting.studentId,
            recordId: meeting.id,
          },
        });
      }
    }
    if (shiftDate(date, -1) === today) {
      for (const parent of parentAccounts) {
        candidates.push({
          userId: parent.id,
          eventType: "parent_meeting_tomorrow",
          recordId: meeting.id,
          title: "Ngày mai có lịch họp ba bên",
          body: `${meeting.studentName}${details ? ` · ${details}` : ""}`,
          route: {
            section: "meetings",
            studentId: meeting.studentId,
            recordId: meeting.id,
          },
        });
      }
    }
  }

  let created = 0;
  for (const candidate of candidates) {
    if (await createNotification(candidate)) created += 1;
  }
  return created;
}

export async function registerNotificationRoutes(
  app: Express,
  findAccountByToken: FindAccountByToken
): Promise<() => Promise<number>> {
  const authenticate = async (
    req: Request,
    res: Response
  ): Promise<StoredAccount | null> => {
    const token = getBearerToken(req);
    const account = token ? await findAccountByToken(token) : null;
    if (!account) {
      res.status(401).json({
        error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
        code: "UNAUTHORIZED",
      });
      return null;
    }
    return account;
  };

  app.get("/api/notifications/vapid-public-key", (_req, res) => {
    const vapid = configuredVapid();
    res.json({ publicKey: vapid?.publicKey ?? null });
  });

  app.get("/api/notifications", async (req, res) => {
    const account = await authenticate(req, res);
    if (!account) return;
    try {
      const db = getDatabase();
      const [rows, subscriptions] = await Promise.all([
        db.selectWhere<NotificationRow>(
          NOTIFICATIONS_TABLE,
          "user_id",
          account.id
        ),
        db.selectWhere<SubscriptionRow>(
          SUBSCRIPTIONS_TABLE,
          "user_id",
          account.id
        ),
      ]);
      const sorted = rows
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 100);
      res.json({
        notifications: sorted.map(toAppNotification),
        unreadCount: rows.filter((row) => !row.read_at).length,
        pushEnabled: subscriptions.some((subscription) => subscription.enabled),
        subscriptionIds: subscriptions
          .filter((subscription) => subscription.enabled)
          .map((subscription) => subscription.id),
        vapidConfigured: Boolean(configuredVapid()),
      });
    } catch (error) {
      console.error("[notifications] Unable to load notification center:", error);
      res.status(503).json({ error: "Không tải được trung tâm thông báo." });
    }
  });

  app.post("/api/notifications/subscriptions", async (req, res) => {
    const account = await authenticate(req, res);
    if (!account) return;
    if (!configuredVapid()) {
      res.status(503).json({
        error: "Máy chủ chưa cấu hình khóa Web Push.",
        code: "PUSH_NOT_CONFIGURED",
      });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const subscription = body.subscription as
      | {
          endpoint?: unknown;
          keys?: { p256dh?: unknown; auth?: unknown };
        }
      | undefined;
    const endpoint =
      typeof subscription?.endpoint === "string"
        ? subscription.endpoint
        : "";
    const p256dh =
      typeof subscription?.keys?.p256dh === "string"
        ? subscription.keys.p256dh
        : "";
    const authKey =
      typeof subscription?.keys?.auth === "string"
        ? subscription.keys.auth
        : "";
    let parsedEndpoint: URL | null = null;
    try {
      parsedEndpoint = new URL(endpoint);
    } catch {
      parsedEndpoint = null;
    }
    if (
      !parsedEndpoint ||
      parsedEndpoint.protocol !== "https:" ||
      !(
        parsedEndpoint.hostname === "fcm.googleapis.com" ||
        parsedEndpoint.hostname === "web.push.apple.com" ||
        parsedEndpoint.hostname.endsWith(".push.services.mozilla.com")
      ) ||
      endpoint.length > 3000 ||
      p256dh.length < 20 ||
      authKey.length < 10
    ) {
      res.status(400).json({
        error: "Thông tin đăng ký thông báo trên thiết bị không hợp lệ.",
        code: "INVALID_SUBSCRIPTION",
      });
      return;
    }
    const now = new Date().toISOString();
    const row: SubscriptionRow = {
      id: crypto.createHash("sha256").update(endpoint).digest("hex"),
      user_id: account.id,
      endpoint,
      p256dh,
      auth_key: authKey,
      user_agent:
        typeof req.headers["user-agent"] === "string"
          ? req.headers["user-agent"].slice(0, 500)
          : null,
      enabled: true,
      created_at: now,
      updated_at: now,
    };
    try {
      await getDatabase().upsert(SUBSCRIPTIONS_TABLE, [row], "id");
      res.json({ ok: true });
    } catch (error) {
      console.error("[notifications] Unable to save push subscription:", error);
      res.status(503).json({ error: "Không lưu được thiết lập thông báo." });
    }
  });

  app.delete("/api/notifications/subscriptions", async (req, res) => {
    const account = await authenticate(req, res);
    if (!account) return;
    const endpoint =
      typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
    if (!endpoint) {
      res.status(400).json({ error: "Thiếu địa chỉ thiết bị cần tắt." });
      return;
    }
    const id = crypto.createHash("sha256").update(endpoint).digest("hex");
    try {
      const rows = await getDatabase().selectWhere<SubscriptionRow>(
        SUBSCRIPTIONS_TABLE,
        "user_id",
        account.id
      );
      if (rows.some((row) => row.id === id)) {
        await getDatabase().deleteWhere(SUBSCRIPTIONS_TABLE, "id", [id]);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error("[notifications] Unable to remove push subscription:", error);
      res.status(503).json({ error: "Không tắt được thông báo trên thiết bị." });
    }
  });

  app.post("/api/notifications/:id/read", async (req, res) => {
    const account = await authenticate(req, res);
    if (!account) return;
    try {
      const db = getDatabase();
      const rows = await db.selectWhere<NotificationRow>(
        NOTIFICATIONS_TABLE,
        "user_id",
        account.id
      );
      const row = rows.find((item) => item.id === req.params.id);
      if (row && !row.read_at) {
        await db.upsert(
          NOTIFICATIONS_TABLE,
          [{ ...row, read_at: new Date().toISOString() }],
          "id"
        );
      }
      res.json({ ok: true });
    } catch (error) {
      console.error("[notifications] Unable to mark notification read:", error);
      res.status(503).json({ error: "Không cập nhật được trạng thái đã đọc." });
    }
  });

  app.post("/api/notifications/read-all", async (req, res) => {
    const account = await authenticate(req, res);
    if (!account) return;
    try {
      const db = getDatabase();
      const rows = await db.selectWhere<NotificationRow>(
        NOTIFICATIONS_TABLE,
        "user_id",
        account.id
      );
      const readAt = new Date().toISOString();
      await db.upsert(
        NOTIFICATIONS_TABLE,
        rows
          .filter((row) => !row.read_at)
          .map((row) => ({ ...row, read_at: readAt })),
        "id"
      );
      res.json({ ok: true });
    } catch (error) {
      console.error("[notifications] Unable to mark all notifications read:", error);
      res.status(503).json({ error: "Không cập nhật được trạng thái đã đọc." });
    }
  });

  app.post("/api/notifications/test", async (req, res) => {
    const account = await authenticate(req, res);
    if (!account) return;
    try {
      const created = await createNotification({
        userId: account.id,
        eventType: "notification_test",
        recordId: account.id,
        title: "Thông báo thử",
        body: "Thiết bị đã nhận được thông báo từ La Bàn Lựa Chọn.",
        route: {
          section:
            account.role === "teacher"
              ? "class"
              : account.role === "parent"
                ? "progress"
                : "overview",
        },
      });
      res.json({ ok: true, created });
    } catch (error) {
      console.error("[notifications] Unable to send test notification:", error);
      res.status(503).json({ error: "Không gửi được thông báo thử." });
    }
  });

  app.post("/api/notifications/run", async (req, res) => {
    const token = getBearerToken(req);
    const cronSecret = (process.env.NOTIFICATION_CRON_SECRET ?? "").trim();
    const cronAuthorized =
      Boolean(token && cronSecret) &&
      Buffer.byteLength(token ?? "") === Buffer.byteLength(cronSecret) &&
      crypto.timingSafeEqual(
        Buffer.from(token ?? ""),
        Buffer.from(cronSecret)
      );
    const account = cronAuthorized ? null : await authenticate(req, res);
    if (!cronAuthorized && !account) return;
    if (!cronAuthorized && account?.role !== "teacher") {
      res.status(403).json({
        error: "Chỉ tài khoản Giáo viên mới có thể chạy kiểm tra thông báo.",
      });
      return;
    }
    try {
      const created = await runDailyChecks();
      res.json({ ok: true, created, date: vietnamDate() });
    } catch (error) {
      console.error("[notifications] Daily notification check failed:", error);
      res.status(503).json({ error: "Không chạy được lượt kiểm tra thông báo." });
    }
  });

  return runDailyChecks;
}

export async function notifyJourneyCompletion(
  student: Student,
  previousStudent: Student | undefined
): Promise<void> {
  await notifyParentsOfJourneyCompletion(student, previousStudent);
}

export async function notifyEditedAIResponse(log: AIModerationLog): Promise<void> {
  await notifyStudentOfTeacherEdit(log);
}

export async function runScheduledNotificationChecks(): Promise<number> {
  return runDailyChecks();
}

export { DAILY_CHECK_INTERVAL_MS, isJourneyComplete, vietnamDate };
