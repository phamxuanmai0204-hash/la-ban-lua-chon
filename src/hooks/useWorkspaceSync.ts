import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  AIMessage,
  AIModerationLog,
  AppState,
  AuthSession,
  Meeting,
  Student,
} from "../types";
import {
  fetchCloudStorageKind,
  pullWorkspace,
  pushWorkspace,
  type CloudStorageKind,
  type WorkspaceDelta,
  type WorkspaceSnapshot,
} from "../services/workspaceSync";

const PULL_INTERVAL_MS = 6000;
const PUSH_DEBOUNCE_MS = 500;

export type WorkspaceSyncStatus =
  | "idle"
  | "local"
  | "syncing"
  | "synced"
  | "error"
  | "offline";

interface SyncedMaps {
  students: Map<string, string>;
  messages: Map<string, string>;
  logs: Map<string, string>;
  meetings: Map<string, string>;
  settings: string | null;
}

function emptyMaps(): SyncedMaps {
  return {
    students: new Map(),
    messages: new Map(),
    logs: new Map(),
    meetings: new Map(),
    settings: null,
  };
}

/**
 * So sánh theo đúng ngữ nghĩa JSON của dữ liệu lưu trữ: bỏ qua khóa có giá trị
 * `undefined` (JSON.stringify cũng bỏ) để bản local và bản máy chủ trả về được
 * coi là giống nhau, tránh việc đồng bộ ghi đè state sau mỗi lần lưu.
 */
function serialize(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => serialize(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${serialize(record[key])}`)
    .join(",")}}`;
}

function hasStoredInterestQuiz(value: unknown): boolean {
  const profile = (
    value as { profile?: { interestQuiz?: unknown } } | null | undefined
  )?.profile;
  const quiz = profile?.interestQuiz;
  return Boolean(quiz && typeof quiz === "object");
}

function hasStudentConfirmation(value: unknown): boolean {
  const commitment = (
    value as { commitment?: { studentConfirmedAt?: unknown } } | null | undefined
  )?.commitment;
  return Boolean(commitment?.studentConfirmedAt);
}

function hasStoredSummary(value: unknown): boolean {
  const summary = (value as { summary?: unknown } | null | undefined)?.summary;
  return Boolean(summary && typeof summary === "object");
}

interface MergeResult {
  items: Student[] | AIMessage[] | AIModerationLog[] | Meeting[];
  changed: boolean;
}

interface MergeOptions<T> {
  /** Chỉ tài khoản giáo viên mới được coi snapshot máy chủ là chuẩn để xoá bản local. */
  allowDelete?: boolean;
  /** Giữ bản local khi bản remote rõ ràng cũ hơn (vd. mất kết quả trắc nghiệm). */
  keepLocal?: (localItem: T, remoteItem: T) => boolean;
  /**
   * So sánh `syncRevision` trước tiên: bản có số hiệu cao hơn là bản mới hơn.
   * Nhờ vậy một tab/thiết bị chưa cập nhật không thể ghi đè thay đổi mới.
   */
  useRevision?: boolean;
}

function revisionOf(value: unknown): number {
  const revision = (value as { syncRevision?: unknown } | null | undefined)
    ?.syncRevision;
  return typeof revision === "number" && Number.isFinite(revision)
    ? revision
    : 0;
}

/**
 * Gộp snapshot máy chủ vào state local. Nguyên tắc: không bao giờ ghi đè thay
 * đổi local khi bản remote chưa phản ánh thay đổi đó; các bản ghi vừa push
 * (`trustedIds`) được giữ nguyên và sẽ được đẩy lại nếu máy chủ trả về bản cũ.
 */
function mergeEntities<T extends { id: string }>(
  local: T[],
  remote: T[],
  synced: Map<string, string>,
  initial: boolean,
  options: MergeOptions<T> = {},
  trustedIds?: Set<string>
): MergeResult {
  const localById = new Map(local.map((item) => [item.id, item]));
  const remoteIds = new Set(remote.map((item) => item.id));
  const merged = new Map(localById);
  let changed = false;

  for (const remoteItem of remote) {
    const id = remoteItem.id;
    const remoteSerialized = serialize(remoteItem);
    const localItem = localById.get(id);
    if (!localItem) {
      merged.set(id, remoteItem);
      synced.set(id, remoteSerialized);
      changed = true;
      continue;
    }
    const localSerialized = serialize(localItem);
    if (localSerialized === remoteSerialized) {
      synced.set(id, remoteSerialized);
      continue;
    }
    if (options.keepLocal?.(localItem, remoteItem)) {
      // Giữ bản local; xoá baseline để lần push kế tiếp đẩy bản local lên.
      synced.delete(id);
      continue;
    }
    if (options.useRevision) {
      const localRevision = revisionOf(localItem);
      const remoteRevision = revisionOf(remoteItem);
      if (remoteRevision > localRevision) {
        // Máy chủ có bản mới hơn: nhận để hồ sơ không bị kéo về trạng thái cũ.
        merged.set(id, remoteItem);
        synced.set(id, remoteSerialized);
        changed = true;
        continue;
      }
      if (localRevision > remoteRevision) {
        // Local mới hơn bản máy chủ trả về: giữ local và đẩy lại ở lần push sau.
        synced.delete(id);
        continue;
      }
    }
    if (trustedIds?.has(id)) {
      // Vừa push nhưng phản hồi máy chủ chưa có bản mới (đọc trễ/cũ):
      // giữ bản local và xoá baseline để lần push sau gửi lại.
      synced.delete(id);
      continue;
    }
    const pendingLocal = localSerialized !== synced.get(id);
    if (!initial && pendingLocal) {
      // Local có thay đổi chưa lên máy chủ — giữ local, chờ push.
      continue;
    }
    merged.set(id, remoteItem);
    synced.set(id, remoteSerialized);
    changed = true;
  }

  if (options.allowDelete) {
    for (const id of [...merged.keys()]) {
      if (remoteIds.has(id)) continue;
      if (synced.has(id)) {
        merged.delete(id);
        synced.delete(id);
        changed = true;
      }
    }
  }

  return { items: [...merged.values()] as unknown as MergeResult["items"], changed };
}

interface ApplyPlan {
  nextState: AppState | null;
  maps: SyncedMaps;
}

function applyRemoteSnapshot(
  state: AppState,
  snapshot: WorkspaceSnapshot,
  currentMaps: SyncedMaps,
  initial: boolean,
  authoritative = false,
  trustedIds?: Set<string>
): ApplyPlan {
  const maps: SyncedMaps = {
    students: new Map(currentMaps.students),
    messages: new Map(currentMaps.messages),
    logs: new Map(currentMaps.logs),
    meetings: new Map(currentMaps.meetings),
    settings: currentMaps.settings,
  };

  const students = mergeEntities(
    state.students,
    snapshot.students,
    maps.students,
    initial,
    {
      allowDelete: authoritative,
      useRevision: true,
      // Không bao giờ để một bản ghi cũ (chưa có kết quả trắc nghiệm, chưa xác
      // nhận Phiếu đồng hành hoặc chưa có hồ sơ tổng hợp) ghi đè hồ sơ đã hoàn
      // tất trên thiết bị này.
      keepLocal: (localItem, remoteItem) => {
        if (
          hasStoredInterestQuiz(localItem) &&
          !hasStoredInterestQuiz(remoteItem)
        ) {
          return true;
        }
        // Chỉ giữ xác nhận khi lựa chọn không đổi; nếu em chủ động đổi phương
        // án thì cả hai bên phải được phép xoá xác nhận cũ.
        const sameChoice =
          (localItem as Student).commitment?.chosenOption.trim() ===
          (remoteItem as Student).commitment?.chosenOption.trim();
        if (!sameChoice) return false;
        if (
          hasStudentConfirmation(localItem) &&
          !hasStudentConfirmation(remoteItem)
        ) {
          return true;
        }
        return (
          hasStoredSummary(localItem) &&
          hasStudentConfirmation(localItem) &&
          !hasStoredSummary(remoteItem)
        );
      },
    },
    trustedIds
  );
  const messages = mergeEntities(
    state.aiMessages,
    snapshot.aiMessages,
    maps.messages,
    initial,
    {},
    trustedIds
  );
  const logs = mergeEntities(
    state.aiModerationLogs,
    snapshot.aiModerationLogs,
    maps.logs,
    initial,
    {},
    trustedIds
  );
  const meetings = mergeEntities(
    state.meetings,
    snapshot.meetings,
    maps.meetings,
    initial,
    {},
    trustedIds
  );

  let settingsChanged = false;
  let approval = state.settings.requireTeacherApprovalBeforeDisplay;
  const remoteApproval = snapshot.settings?.requireTeacherApprovalBeforeDisplay;
  if (typeof remoteApproval === "boolean") {
    const remoteSerialized = serialize(remoteApproval);
    const pendingLocal = serialize(approval) !== maps.settings;
    if (initial || !pendingLocal) {
      if (approval !== remoteApproval) {
        approval = remoteApproval;
        settingsChanged = true;
      }
      maps.settings = remoteSerialized;
    }
  }

  const changed =
    students.changed ||
    messages.changed ||
    logs.changed ||
    meetings.changed ||
    settingsChanged;
  if (!changed) {
    return { nextState: null, maps };
  }

  return {
    maps,
    nextState: {
      ...state,
      students: students.items as Student[],
      aiMessages: messages.items as AIMessage[],
      aiModerationLogs: logs.items as AIModerationLog[],
      meetings: meetings.items as Meeting[],
      settings: {
        ...state.settings,
        requireTeacherApprovalBeforeDisplay: approval,
      },
    },
  };
}

type AccessScope = { teacher: boolean; ids: Set<string> };

function accessScope(session: AuthSession): AccessScope {
  if (session.user.role === "teacher") {
    return { teacher: true, ids: new Set() };
  }
  if (session.user.role === "student") {
    return { teacher: false, ids: new Set([`acc:${session.user.id}`]) };
  }
  return {
    teacher: false,
    ids: new Set(
      (session.user.linkedChildren ?? []).map((child) => child.studentId)
    ),
  };
}

function buildDelta(
  state: AppState,
  session: AuthSession,
  maps: SyncedMaps
): WorkspaceDelta | null {
  const scope = accessScope(session);
  const visible = (studentId: string) =>
    scope.teacher || scope.ids.has(studentId);

  const delta: WorkspaceDelta = {};
  let hasChange = false;

  const students = state.students.filter(
    (student) => visible(student.id) && serialize(student) !== maps.students.get(student.id)
  );
  if (students.length > 0) {
    delta.students = students;
    hasChange = true;
  }

  if (session.user.role !== "parent") {
    const messages = state.aiMessages.filter(
      (message) =>
        visible(message.studentId) &&
        serialize(message) !== maps.messages.get(message.id)
    );
    if (messages.length > 0) {
      delta.aiMessages = messages;
      hasChange = true;
    }

    const logs = state.aiModerationLogs.filter(
      (log) =>
        visible(log.studentId) && serialize(log) !== maps.logs.get(log.id)
    );
    if (logs.length > 0) {
      delta.aiModerationLogs = logs;
      hasChange = true;
    }
  }

  if (session.user.role !== "student") {
    const meetings = state.meetings.filter(
      (meeting) =>
        visible(meeting.studentId) &&
        serialize(meeting) !== maps.meetings.get(meeting.id)
    );
    if (meetings.length > 0) {
      delta.meetings = meetings;
      hasChange = true;
    }
  }

  if (
    session.user.role === "teacher" &&
    serialize(state.settings.requireTeacherApprovalBeforeDisplay) !==
      maps.settings
  ) {
    delta.settings = {
      requireTeacherApprovalBeforeDisplay:
        state.settings.requireTeacherApprovalBeforeDisplay,
    };
    hasChange = true;
  }

  return hasChange ? delta : null;
}

/** Mã các bản ghi vừa được gửi lên máy chủ trong một lần push. */
function pushedIds(delta: WorkspaceDelta): Set<string> {
  const ids = new Set<string>();
  for (const student of delta.students ?? []) ids.add(student.id);
  for (const message of delta.aiMessages ?? []) ids.add(message.id);
  for (const log of delta.aiModerationLogs ?? []) ids.add(log.id);
  for (const meeting of delta.meetings ?? []) ids.add(meeting.id);
  return ids;
}

interface UseWorkspaceSyncOptions {
  session: AuthSession | null;
  hydrated: boolean;
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
}

export interface WorkspaceSyncState {
  status: WorkspaceSyncStatus;
  lastSyncedAt: number | null;
  storageKind: CloudStorageKind | null;
}

export function useWorkspaceSync({
  session,
  hydrated,
  appState,
  setAppState,
}: UseWorkspaceSyncOptions): WorkspaceSyncState {
  const [status, setStatus] = useState<WorkspaceSyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [storageKind, setStorageKind] = useState<CloudStorageKind | null>(null);
  const [tick, setTick] = useState(0);

  const mapsRef = useRef<SyncedMaps>(emptyMaps());
  const initializedRef = useRef(false);
  const pushInFlightRef = useRef(false);
  /** Tăng mỗi khi push thành công: vô hiệu hoá các pull đang bay từ trước. */
  const syncEpochRef = useRef(0);
  /** Đánh số thứ tự pull để bỏ qua phản hồi của request cũ hơn. */
  const pullSeqRef = useRef(0);
  const appStateRef = useRef(appState);
  appStateRef.current = appState;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const sessionToken = session?.token ?? "";
  const enabled =
    hydrated && Boolean(session) && !sessionToken.startsWith("local-");

  useEffect(() => {
    if (enabled) {
      void fetchCloudStorageKind().then((kind) => {
        if (kind) setStorageKind(kind);
      });
    }
  }, [enabled]);

  useEffect(() => {
    mapsRef.current = emptyMaps();
    initializedRef.current = false;
    pushInFlightRef.current = false;
    syncEpochRef.current += 1;
    pullSeqRef.current += 1;

    if (!enabled) {
      setStatus(session ? "local" : "idle");
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStatus("offline");
    } else {
      setStatus("syncing");
    }

    let cancelled = false;
    const authoritative = sessionRef.current?.user.role === "teacher";

    const applySnapshot = (
      snapshot: WorkspaceSnapshot,
      initial: boolean
    ) => {
      const plan = applyRemoteSnapshot(
        appStateRef.current,
        snapshot,
        mapsRef.current,
        initial,
        authoritative
      );
      mapsRef.current = plan.maps;
      if (plan.nextState) {
        setAppState(plan.nextState);
      }
    };

    const runPull = async (initial: boolean) => {
      const current = sessionRef.current;
      if (!current || current.token.startsWith("local-")) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        if (!cancelled) setStatus("offline");
        return;
      }
      const epoch = syncEpochRef.current;
      const seq = (pullSeqRef.current += 1);
      const snapshot = await pullWorkspace(current);
      if (cancelled) return;
      // Bỏ qua phản hồi đã cũ: nếu vừa push xong hoặc đã có pull mới hơn thì
      // snapshot này có thể thiếu các thay đổi vừa lưu.
      if (epoch !== syncEpochRef.current || seq !== pullSeqRef.current) return;
      if (!snapshot) {
        if (!initializedRef.current) setStatus("error");
        else if (!cancelled) setStatus("syncing");
        setTick((value) => value + 1);
        return;
      }
      applySnapshot(snapshot, initial);
      initializedRef.current = true;
      setStatus("synced");
      setLastSyncedAt(Date.now());
      setTick((value) => value + 1);
    };

    void runPull(true);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void runPull(false);
    }, PULL_INTERVAL_MS);
    const handleFocus = () => void runPull(false);
    const handleOnline = () => void runPull(false);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, [enabled, sessionToken, setAppState]);

  useEffect(() => {
    if (!enabled || !initializedRef.current) return;
    const current = sessionRef.current;
    if (!current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStatus("offline");
      return;
    }

    let delta: WorkspaceDelta | null;
    try {
      delta = buildDelta(appStateRef.current, current, mapsRef.current);
    } catch {
      delta = null;
    }
    if (!delta) return;

    const timer = window.setTimeout(async () => {
      if (pushInFlightRef.current) return;
      const active = sessionRef.current;
      if (!active || active.token !== current.token) return;
      pushInFlightRef.current = true;
      setStatus("syncing");
      const snapshot = await pushWorkspace(active, delta);
      pushInFlightRef.current = false;
      if (!snapshot) {
        setStatus(
          typeof navigator !== "undefined" && navigator.onLine === false
            ? "offline"
            : "error"
        );
        return;
      }
      // Push mới hơn mọi pull đang bay → bỏ các snapshot cũ khi chúng về.
      syncEpochRef.current += 1;
      setStatus("synced");
      setLastSyncedAt(Date.now());
      const plan = applyRemoteSnapshot(
        appStateRef.current,
        snapshot,
        mapsRef.current,
        false,
        current.user.role === "teacher",
        pushedIds(delta)
      );
      mapsRef.current = plan.maps;
      if (plan.nextState) {
        setAppState(plan.nextState);
      }
      if (delta.settings) {
        mapsRef.current.settings = serialize(
          delta.settings.requireTeacherApprovalBeforeDisplay
        );
      }
      setTick((value) => value + 1);
    }, PUSH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [appState, enabled, sessionToken, setAppState, tick]);

  return { status, lastSyncedAt, storageKind };
}
