import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type, type GenerateContentConfig } from "@google/genai";
import {
  anDanhHoa,
  checkLayer1Sensitive,
  checkLayer2OutputSafety,
} from "./src/services/safety.ts";
import type { AIQuestionType } from "./src/types.ts";
import { registerAuthRoutes } from "./src/server/authApi.ts";
import { DAILY_CHECK_INTERVAL_MS } from "./src/server/notifications.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SYSTEM_PROMPT = `Bạn là trợ lí đặt câu hỏi trong ứng dụng La Bàn Lựa Chọn, đồng hành với học sinh lớp 9 (khoảng 14–15 tuổi) đang chọn hướng đi sau THCS. Xưng "mình", gọi học sinh là "em".
Nhiệm vụ: giúp em TỰ suy nghĩ bằng câu hỏi gợi mở, dựa trên tiêu chí em đã tự đặt và những gì em vừa viết.
Bắt buộc:
- Trả lời tối đa 2 câu ngắn, kết thúc bằng đúng 1 câu hỏi.
- Gọi đúng điều em vừa viết, nhắc lại tiêu chí em đã đặt nếu có (được cung cấp trong ngữ cảnh).
- Không bao giờ nói "em nên chọn…", không xếp hạng phương án, không khen chê trường hay nghề cụ thể, không so sánh em với bạn khác.
- Không dùng từ "FOBO" hay bất kỳ nhãn tâm lí nào.
- Không đưa ra số liệu (học phí, điểm chuẩn, lương) – nếu em hỏi, đề nghị em hỏi thầy cô hoặc xem thẻ lộ trình do nhà trường cập nhật.
- Nếu em nhắc tới áp lực gia đình nặng nề, buồn bã kéo dài, bị la mắng, muốn bỏ học hoặc dấu hiệu căng thẳng: trả lời ấm áp, ngắn gọn, khuyến khích em nói chuyện trực tiếp với thầy cô chủ nhiệm, và đặt cờ NHAY_CAM = true. Không tư vấn tâm lí.
Ví dụ câu hỏi tốt: "Trường đó có đáp ứng tiêu chí 'gần nhà' và 'chi phí vừa phải' em đã đặt chưa?", "Điều gì khiến em muốn đổi ý lúc này?"
Trả về JSON theo schema: reply, loai_cau_hoi ("doi_chieu_tieu_chi" | "phan_tu_cam_xuc" | "goi_mo_thong_tin" | "dong_vien"), nhay_cam (boolean), dau_hieu (mô tả ngắn hành vi cho giáo viên hoặc chuỗi rỗng).`;

/**
 * Tên model Gemini. Có thể ghi đè bằng biến môi trường GEMINI_MODEL khi nhà
 * cung cấp đổi mã model; mặc định dùng alias ổn định "gemini-flash-latest".
 * GEMINI_MODEL có thể chứa nhiều mã cách nhau bằng dấu phẩy để thử lần lượt.
 */
const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";
const GEMINI_MODEL = ((process.env.GEMINI_MODEL || "").split(",")[0] || "").trim() || DEFAULT_GEMINI_MODEL;
/** Các model dự phòng khi model chính không tồn tại/chưa mở cho khóa API. */
const GEMINI_FALLBACK_MODELS = ["gemini-2.0-flash", "gemini-1.5-flash"];
/** Model đang hoạt động, ghi nhớ sau lần gọi thành công để khỏi thử lại model lỗi. */
let resolvedGeminiModel: string | null = null;

interface JournalContextItem {
  date: string;
  activityType: string;
  content: string;
}

interface QuestionRequestBody {
  studentCode?: string;
  studentMessage?: string;
  triggerReason?: string;
  currentStep?: string;
  criteria?: string[];
  consideredOptions?: string[];
  committedOption?: string | null;
  deadlineDate?: string;
  recentJournals?: JournalContextItem[];
  behavioralSignals?: string[];
}

interface AIQuestionResult {
  reply: string;
  nhay_cam: boolean;
  dau_hieu: string;
  loai_cau_hoi: AIQuestionType;
  layer1Triggered: boolean;
  layer2Filtered: boolean;
  layer2Reason?: string;
  originalAiReply?: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function buildAnonymizedQuestionContext(body: QuestionRequestBody) {
  const code = (body.studentCode || "HS Ẩn danh").trim();
  const safeMessage = anDanhHoa(body.studentMessage || "", code);
  const criteria = Array.isArray(body.criteria)
    ? body.criteria.map((c) => anDanhHoa(c, code)).filter(Boolean)
    : [];
  const options = Array.isArray(body.consideredOptions)
    ? body.consideredOptions.map((o) => anDanhHoa(o, code)).filter(Boolean)
    : [];
  const recentJournals = Array.isArray(body.recentJournals)
    ? body.recentJournals.slice(0, 3).map((j) => ({
        date: j.date,
        activityType: j.activityType,
        content: anDanhHoa(j.content, code),
      }))
    : [];
  const signals = Array.isArray(body.behavioralSignals)
    ? body.behavioralSignals.map((s) => anDanhHoa(s, code)).filter(Boolean)
    : [];

  const prompt = [
    `Ngữ cảnh học sinh (${code}):`,
    `- Bước hành trình hiện tại: ${body.currentStep || "Chưa xác định"}`,
    `- Tiêu chí "đủ tốt" em đã tự đặt: ${
      criteria.length > 0 ? criteria.join("; ") : "Chưa đặt tiêu chí cụ thể"
    }`,
    `- Danh sách cân nhắc hiện tại (tối đa 3): ${
      options.length > 0 ? options.join("; ") : "Chưa có phương án"
    }`,
    `- Phương án đã chốt: ${
      body.committedOption ? anDanhHoa(body.committedOption, code) : "Chưa chốt"
    }`,
    `- Hạn chốt em đặt: ${body.deadlineDate || "Chưa đặt"}`,
    `- 3 mục nhật ký gần nhất: ${
      recentJournals.length > 0
        ? recentJournals
            .map((j) => `[${j.date} - ${j.activityType}] ${j.content}`)
            .join(" || ")
        : "Chưa có nhật ký"
    }`,
    `- Dấu hiệu hành vi gần đây (mô tả): ${
      signals.length > 0 ? signals.join("; ") : "Ổn định, chưa có dấu hiệu đặc biệt"
    }`,
    body.triggerReason ? `- Ngữ cảnh kích hoạt: ${body.triggerReason}` : "",
    `- Điều em vừa viết: "${safeMessage}"`,
  ]
    .filter(Boolean)
    .join("\n");

  return { code, safeMessage, criteria, prompt };
}

const QUESTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description:
        "Câu phản hồi tối đa 2 câu ngắn, kết thúc bằng đúng 1 câu hỏi gợi mở.",
    },
    loai_cau_hoi: {
      type: Type.STRING,
      enum: [
        "doi_chieu_tieu_chi",
        "phan_tu_cam_xuc",
        "goi_mo_thong_tin",
        "dong_vien",
      ],
      description: "Phân loại câu hỏi gợi mở phù hợp với nội dung em vừa chia sẻ.",
    },
    nhay_cam: {
      type: Type.BOOLEAN,
      description:
        "True nếu học sinh có dấu hiệu áp lực nặng nề, bị đánh, buồn kéo dài hoặc muốn bỏ học.",
    },
    dau_hieu: {
      type: Type.STRING,
      description:
        "Mô tả ngắn hành vi để giáo viên theo dõi (hoặc chuỗi rỗng nếu bình thường).",
    },
  },
  required: ["reply", "loai_cau_hoi", "nhay_cam", "dau_hieu"],
  propertyOrdering: ["reply", "loai_cau_hoi", "nhay_cam", "dau_hieu"],
};

function normalizeQuestionType(raw?: string): AIQuestionType {
  if (
    raw === "doi_chieu_tieu_chi" ||
    raw === "phan_tu_cam_xuc" ||
    raw === "goi_mo_thong_tin" ||
    raw === "dong_vien"
  ) {
    return raw;
  }
  return "doi_chieu_tieu_chi";
}

function finalizeWithLayer2(
  parsed: Partial<{
    reply: string;
    nhay_cam: boolean;
    dau_hieu: string;
    loai_cau_hoi: string;
  }>,
  criteria: string[]
): AIQuestionResult {
  const rawReply = (parsed.reply || "").trim();
  const layer2 = checkLayer2OutputSafety(rawReply, criteria);

  if (layer2.blocked) {
    const reasonText = layer2.reasons.join("; ");
    return {
      reply: layer2.safeReply,
      nhay_cam: Boolean(parsed.nhay_cam),
      dau_hieu:
        typeof parsed.dau_hieu === "string" && parsed.dau_hieu.trim()
          ? parsed.dau_hieu.trim()
          : `Bộ lọc Lớp 2 đã thay thế phản hồi AI (${reasonText}).`,
      loai_cau_hoi: "doi_chieu_tieu_chi",
      layer1Triggered: false,
      layer2Filtered: true,
      layer2Reason: reasonText,
      originalAiReply: rawReply,
    };
  }

  return {
    reply: rawReply,
    nhay_cam: Boolean(parsed.nhay_cam),
    dau_hieu: typeof parsed.dau_hieu === "string" ? parsed.dau_hieu.trim() : "",
    loai_cau_hoi: normalizeQuestionType(parsed.loai_cau_hoi),
    layer1Triggered: false,
    layer2Filtered: false,
  };
}

/**
 * Extracts partial string content of `"reply": "..."` while JSON chunks are streaming in.
 */
function extractPartialJsonReply(buffer: string): string {
  const match = /"reply"\s*:\s*"/.exec(buffer);
  if (!match) return "";
  let idx = match.index + match[0].length;
  let result = "";
  while (idx < buffer.length) {
    const ch = buffer[idx];
    if (ch === '"') {
      break;
    }
    if (ch === "\\") {
      if (idx + 1 >= buffer.length) break;
      const next = buffer[idx + 1];
      if (next === "n") result += "\n";
      else if (next === "t") result += "\t";
      else if (next === "r") result += "\r";
      else if (next === '"' || next === "\\" || next === "/") result += next;
      else if (next === "u" && idx + 5 < buffer.length) {
        const hex = buffer.slice(idx + 2, idx + 6);
        const code = parseInt(hex, 16);
        if (!Number.isNaN(code)) {
          result += String.fromCharCode(code);
        }
        idx += 4;
      }
      idx += 2;
      continue;
    }
    result += ch;
    idx += 1;
  }
  return result;
}

interface GeminiErrorInfo {
  status: number;
  code: string;
  message: string;
  detail: string;
}

function formatGeminiError(err: unknown): GeminiErrorInfo {
  const msg = err instanceof Error ? err.message : String(err);
  const raw = err as
    | {
        status?: number;
        code?: string | number;
        error?: { status?: string; message?: string };
      }
    | null
    | undefined;
  const httpStatus =
    typeof raw?.status === "number" ? raw.status : undefined;
  const apiStatus =
    typeof raw?.error?.status === "string" ? raw.error.status : undefined;
  const apiMessage = raw?.error?.message ?? msg;
  const activeModel = resolvedGeminiModel ?? GEMINI_MODEL;
  const detail = `model=${activeModel}; status=${httpStatus ?? apiStatus ?? "n/a"}; ${apiMessage}`
    .replace(/\s+/g, " ")
    .slice(0, 400);

  const modelMissing =
    httpStatus === 404 ||
    apiStatus === "NOT_FOUND" ||
    /NOT_FOUND|not found|unsupported model|is not supported/i.test(msg);
  if (modelMissing) {
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message: `Mô hình Gemini "${activeModel}" không tồn tại hoặc chưa được mở cho khóa API này. Hãy đặt GEMINI_MODEL sang mã model đang hỗ trợ (ví dụ gemini-flash-latest).`,
      detail,
    };
  }
  if (msg.includes("403") || apiStatus === "PERMISSION_DENIED") {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message:
        "Không có quyền truy cập Gemini API. Vui lòng kiểm tra khóa API trong Settings > Secrets.",
      detail,
    };
  }
  if (
    msg.includes("400") ||
    apiStatus === "INVALID_ARGUMENT" ||
    /API_KEY_INVALID|API key not valid/i.test(msg)
  ) {
    return {
      status: 400,
      code: "INVALID_API_KEY",
      message:
        "Khóa Gemini API chưa hợp lệ. Vui lòng cập nhật lại trong Settings > Secrets.",
      detail,
    };
  }
  if (msg.includes("429") || apiStatus === "RESOURCE_EXHAUSTED") {
    return {
      status: 429,
      code: "RATE_LIMITED",
      message:
        "Hệ thống AI đang vượt hạn mức tạm thời (429). Thầy/cô hoặc em vui lòng thử lại sau ít phút.",
      detail,
    };
  }
  return {
    status: 502,
    code: "UPSTREAM_ERROR",
    message:
      "Chưa kết nối được tới dịch vụ Gemini AI lúc này. Vui lòng thử lại sau.",
    detail,
  };
}

/** Lỗi cho biết riêng model không tồn tại/không hỗ trợ — có thể thử model khác. */
function isGeminiModelUnavailable(err: unknown): boolean {
  return formatGeminiError(err).code === "MODEL_NOT_FOUND";
}

/** Danh sách model khả dụng cho khóa API hiện tại (ListModels), ưu tiên bản flash. */
async function listAvailableGeminiModels(ai: GoogleGenAI): Promise<string[]> {
  try {
    const pager = await ai.models.list();
    const names: string[] = [];
    for await (const model of pager) {
      const name = (model.name || "").replace(/^models\//, "").trim();
      if (!name || !/^gemini/i.test(name)) continue;
      if (/embedding|aqa|imagen|veo|tts|native-audio|live/i.test(name)) continue;
      const actions = model.supportedActions;
      if (
        Array.isArray(actions) &&
        actions.length > 0 &&
        !actions.includes("generateContent")
      ) {
        continue;
      }
      names.push(name);
    }
    return names
      .sort((a, b) => Number(/flash/i.test(b)) - Number(/flash/i.test(a)))
      .slice(0, 6);
  } catch (err) {
    console.warn(
      "[AI] Không truy vấn được ListModels:",
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

/**
 * Gọi Gemini với cơ chế dự phòng model: thử GEMINI_MODEL trước, khi model
 * không tồn tại/chưa mở cho khóa API thì tra ListModels và lần lượt thử các
 * model khả dụng (gemini-2.0-flash, gemini-1.5-flash, ...). Lỗi khác (khóa
 * sai, hạn mức, mất kết nối) được ném ngay để báo đúng nguyên nhân.
 */
async function generateGeminiWithFallback<T>(
  ai: GoogleGenAI,
  endpoint: string,
  call: (model: string) => Promise<T>
): Promise<T> {
  const candidates: string[] = [];
  const push = (model: string) => {
    const name = model.trim();
    if (name && !candidates.includes(name)) candidates.push(name);
  };
  if (resolvedGeminiModel) push(resolvedGeminiModel);
  const envModels = (process.env.GEMINI_MODEL || "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  (envModels.length > 0 ? envModels : [DEFAULT_GEMINI_MODEL]).forEach(push);
  GEMINI_FALLBACK_MODELS.forEach(push);

  let lastError: unknown;
  let discovered = false;
  for (let index = 0; index < candidates.length; index += 1) {
    const model = candidates[index];
    try {
      const result = await call(model);
      if (model !== GEMINI_MODEL) {
        console.log(
          `[AI] ${endpoint}: dùng model dự phòng "${model}" thay cho "${GEMINI_MODEL}".`
        );
      }
      resolvedGeminiModel = model;
      return result;
    } catch (err) {
      if (!isGeminiModelUnavailable(err)) throw err;
      lastError = err;
      console.warn(
        `[AI] ${endpoint}: model "${model}" không khả dụng cho khóa API này, thử model kế tiếp.`
      );
      if (!discovered) {
        discovered = true;
        const available = await listAvailableGeminiModels(ai);
        available.forEach((name, offset) => {
          if (!candidates.includes(name)) candidates.splice(index + 1 + offset, 0, name);
        });
      }
    }
  }
  throw lastError ?? new Error("Không tìm thấy model Gemini khả dụng cho khóa API này.");
}

/** Gọi generateContent qua cơ chế dự phòng model. */
async function generateGeminiContent(
  ai: GoogleGenAI,
  endpoint: string,
  prompt: string,
  config: GenerateContentConfig
) {
  return generateGeminiWithFallback(ai, endpoint, (model) =>
    ai.models.generateContent({ model, contents: prompt, config })
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // 0. Account registration and sign-in (local JSON store, ready to swap for a cloud DB)
  //    Also seeds the single fixed homeroom teacher account CoThuy912.
  const runDailyNotifications = await registerAuthRoutes(app);
  const checkNotifications = () => {
    void runDailyNotifications().catch((error) => {
      console.error("[notifications] Scheduled check failed:", error);
    });
  };
  checkNotifications();
  setInterval(checkNotifications, DAILY_CHECK_INTERVAL_MS);

  // 1. Standard JSON AI question endpoint (with Layer 1 + Anonymization + Schema + Layer 2)
  app.post("/api/ai/question", async (req, res) => {
    const body = (req.body || {}) as QuestionRequestBody;
    const { safeMessage, criteria, prompt } =
      buildAnonymizedQuestionContext(body);

    // Layer 1 (before calling AI): sensitive keyword guard
    const layer1 = checkLayer1Sensitive(safeMessage);
    if (layer1.triggered) {
      const result: AIQuestionResult = {
        reply: layer1.reply!,
        nhay_cam: true,
        dau_hieu: layer1.dauHieu!,
        loai_cau_hoi: "dong_vien",
        layer1Triggered: true,
        layer2Filtered: false,
      };
      res.json(result);
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng thiết lập khóa trong Settings > Secrets.",
      });
      return;
    }

    try {
      const response = await generateGeminiContent(
        ai,
        "/api/ai/question",
        prompt,
        {
          systemInstruction: SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: QUESTION_RESPONSE_SCHEMA,
        }
      );

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(502).json({
          error: "AI chưa trả về nội dung phản hồi. Vui lòng thử lại.",
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      const finalized = finalizeWithLayer2(parsed, criteria);
      res.json(finalized);
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(`Gemini /api/ai/question error [${formatted.code}]`, {
        detail: formatted.detail,
        err,
      });
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        detail: formatted.detail,
      });
    }
  });

  // 2. Streaming SSE AI question endpoint (with Layer 1 + Anonymization + Stream + Layer 2)
  app.post("/api/ai/question/stream", async (req, res) => {
    const body = (req.body || {}) as QuestionRequestBody;
    const { safeMessage, criteria, prompt } =
      buildAnonymizedQuestionContext(body);

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const sendEvent = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    // Layer 1 (before calling AI): no AI call
    const layer1 = checkLayer1Sensitive(safeMessage);
    if (layer1.triggered) {
      const result: AIQuestionResult = {
        reply: layer1.reply!,
        nhay_cam: true,
        dau_hieu: layer1.dauHieu!,
        loai_cau_hoi: "dong_vien",
        layer1Triggered: true,
        layer2Filtered: false,
      };
      sendEvent({ type: "chunk", partialReply: result.reply });
      sendEvent({ type: "done", result });
      res.end();
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      sendEvent({
        type: "error",
        error:
          "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng thiết lập khóa trong Settings > Secrets.",
      });
      res.end();
      return;
    }

    try {
      const stream = await generateGeminiWithFallback(
        ai,
        "/api/ai/question/stream",
        (model) =>
          ai.models.generateContentStream({
            model,
            contents: prompt,
            config: {
              systemInstruction: SYSTEM_PROMPT,
              responseMimeType: "application/json",
              responseSchema: QUESTION_RESPONSE_SCHEMA,
            },
          })
      );

      let fullBuffer = "";
      let lastStreamedReply = "";

      for await (const chunk of stream) {
        const textPart = chunk.text ?? "";
        if (!textPart) continue;
        fullBuffer += textPart;
        const partialReply = extractPartialJsonReply(fullBuffer);
        if (partialReply && partialReply !== lastStreamedReply) {
          lastStreamedReply = partialReply;
          sendEvent({ type: "chunk", partialReply });
        }
      }

      const trimmed = fullBuffer.trim();
      const parsed = JSON.parse(trimmed);
      const finalized = finalizeWithLayer2(parsed, criteria);
      sendEvent({ type: "done", result: finalized });
      res.end();
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(`Gemini /api/ai/question/stream error [${formatted.code}]`, {
        detail: formatted.detail,
        err,
      });
      sendEvent({
        type: "error",
        error: formatted.message,
        code: formatted.code,
        detail: formatted.detail,
      });
      res.end();
    }
  });

  // 3. Teacher AI Tool: "Tóm tắt hành trình" (4-5 descriptive sentences)
  app.post("/api/ai/teacher/journey-summary", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa trong Settings > Secrets.",
      });
      return;
    }

    const body = (req.body || {}) as {
      studentCode?: string;
      currentStep?: string;
      completedSteps?: string[];
      abilitiesTeacherNote?: string;
      abilitiesStudentSelf?: string;
      hollandSummary?: string;
      conditionsSummary?: string;
      criteria?: string[];
      consideredOptions?: { title: string; status: string }[];
      recentJournals?: JournalContextItem[];
      committedOption?: string;
      behavioralSignals?: string[];
    };

    const code = (body.studentCode || "HS Ẩn danh").trim();
    const prompt = [
      `Hãy tóm tắt hành trình định hướng của ${code} cho giáo viên chủ nhiệm xem.`,
      `- Bước hiện tại: ${body.currentStep || "THU"}`,
      `- Bước đã xong: ${(body.completedSteps || []).join(", ") || "Chưa có"}`,
      `- Nhận xét năng lực của GV: ${anDanhHoa(body.abilitiesTeacherNote || "", code)}`,
      `- Tự nhận xét của HS: ${anDanhHoa(body.abilitiesStudentSelf || "", code)}`,
      `- Sở thích nổi bật: ${anDanhHoa(body.hollandSummary || "", code)}`,
      `- Điều kiện thực tế: ${anDanhHoa(body.conditionsSummary || "", code)}`,
      `- Tiêu chí tự đặt: ${(body.criteria || []).map((c) => anDanhHoa(c, code)).join("; ") || "Chưa có"}`,
      `- Phương án đang xét: ${(body.consideredOptions || []).map((o) => `${anDanhHoa(o.title, code)} (${o.status})`).join("; ") || "Chưa có"}`,
      `- Phương án chốt: ${body.committedOption ? anDanhHoa(body.committedOption, code) : "Chưa chốt"}`,
      `- Nhật ký gần đây: ${(body.recentJournals || []).slice(0, 4).map((j) => `[${j.date}] ${anDanhHoa(j.content, code)}`).join(" | ") || "Chưa viết"}`,
      `- Dấu hiệu hành vi: ${(body.behavioralSignals || []).join("; ") || "Ổn định"}`,
    ].join("\n");

    try {
      const response = await generateGeminiContent(
        ai,
        "/api/ai/teacher/journey-summary",
        prompt,
        {
          systemInstruction: `Bạn là trợ lí hỗ trợ giáo viên THCS tổng hợp hồ sơ định hướng học sinh bằng tiếng Việt chuẩn mực, khách quan, giàu tính sư phạm.
Yêu cầu:
- Viết đúng 4–5 câu mô tả bằng lời: học sinh đang ở bước nào, đã làm được những gì (tiêu chí, thử nghiệm, nhật ký, chốt), và điều gì giáo viên cần lưu ý khi đồng hành.
- Tuyệt đối KHÔNG chấm điểm, KHÔNG xếp hạng, KHÔNG dùng nhãn chẩn đoán tâm lí hay từ "FOBO", KHÔNG bịa số liệu học phí/điểm chuẩn.
- Không quyết định thay học sinh hay giáo viên.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: "Đoạn tóm tắt 4–5 câu bằng tiếng Việt cho giáo viên.",
              },
              highlights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "2–3 điểm đáng chú ý ngắn gọn để giáo viên theo dõi.",
              },
            },
            required: ["summary", "highlights"],
          },
        }
      );

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({
        summary: parsed.summary || "",
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(
        `Gemini /api/ai/teacher/journey-summary error [${formatted.code}]`,
        { detail: formatted.detail, err }
      );
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        detail: formatted.detail,
      });
    }
  });

  // 4. Teacher AI Tool: "Gợi ý chương trình họp ba bên"
  app.post("/api/ai/teacher/meeting-agenda", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa trong Settings > Secrets.",
      });
      return;
    }

    const body = (req.body || {}) as {
      studentCode?: string;
      currentStep?: string;
      criteria?: string[];
      consideredOptions?: { title: string; status: string }[];
      committedOption?: string;
      conditionsSummary?: string;
      recentJournals?: JournalContextItem[];
      behavioralSignals?: string[];
    };

    const code = (body.studentCode || "HS Ẩn danh").trim();
    const prompt = [
      `Đề xuất khung câu hỏi cho buổi họp ba bên (Học sinh ${code} – Phụ huynh – Giáo viên chủ nhiệm):`,
      `- Bước hiện tại: ${body.currentStep || "THU"}`,
      `- Tiêu chí HS đặt: ${(body.criteria || []).map((c) => anDanhHoa(c, code)).join("; ") || "Chưa có"}`,
      `- Phương án cân nhắc: ${(body.consideredOptions || []).map((o) => `${anDanhHoa(o.title, code)} (${o.status})`).join("; ") || "Chưa có"}`,
      `- Lựa chọn dự kiến / đã chốt: ${body.committedOption ? anDanhHoa(body.committedOption, code) : "Chưa chốt"}`,
      `- Điều kiện gia đình: ${anDanhHoa(body.conditionsSummary || "", code)}`,
      `- Nhật ký gần đây: ${(body.recentJournals || []).slice(0, 3).map((j) => anDanhHoa(j.content, code)).join(" | ") || "Chưa có"}`,
      `- Lưu ý hành vi: ${(body.behavioralSignals || []).join("; ") || "Không có"}`,
    ].join("\n");

    try {
      const response = await generateGeminiContent(
        ai,
        "/api/ai/teacher/meeting-agenda",
        prompt,
        {
          systemInstruction: `Bạn hỗ trợ giáo viên chủ nhiệm chuẩn bị kịch bản hỏi mở trong buổi họp ba bên (Học sinh – Phụ huynh – Giáo viên).
Yêu cầu:
- Đề xuất 1 lời mở đầu ngắn kết nối phụ huynh và học sinh, và 3–4 câu hỏi gợi mở cụ thể để giáo viên đặt trong buổi họp.
- Câu hỏi phải tôn trọng quyền tự chủ của học sinh, giúp phụ huynh hiểu lộ trình liên thông, không áp đặt hay chê bai học nghề/THPT.
- Không dùng từ "FOBO", không chấm điểm, không đưa số liệu học phí hay điểm chuẩn tự bịa.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              openingNote: {
                type: Type.STRING,
                description: "1–2 câu mở đầu buổi họp tạo không khí lắng nghe.",
              },
              questions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3–4 câu hỏi gợi mở dành cho giáo viên hỏi trong buổi họp.",
              },
            },
            required: ["openingNote", "questions"],
          },
        }
      );

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({
        openingNote: parsed.openingNote || "",
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(
        `Gemini /api/ai/teacher/meeting-agenda error [${formatted.code}]`,
        { detail: formatted.detail, err }
      );
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        detail: formatted.detail,
      });
    }
  });

  // 5. Teacher AI Tool: "Hỗ trợ mã hóa chủ đề" (Braun & Clarke, 2006)
  app.post("/api/ai/teacher/thematic-coding", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa trong Settings > Secrets.",
      });
      return;
    }

    const body = (req.body || {}) as {
      entries?: {
        journalId: string;
        studentCode: string;
        date: string;
        activityType: string;
        content: string;
      }[];
    };

    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) {
      res.status(400).json({ error: "Vui lòng chọn ít nhất một mục nhật ký." });
      return;
    }

    const sanitizedEntries = entries.slice(0, 30).map((item) => ({
      journalId: item.journalId,
      studentCode: item.studentCode,
      sourceLabel: `${item.studentCode} · ${item.activityType} (${item.date})`,
      content: anDanhHoa(item.content, item.studentCode),
    }));

    const prompt = [
      "Hãy thực hiện bước mã hóa ban đầu (initial coding) và gợi ý nhóm chủ đề theo phương pháp phân tích chủ đề của Braun & Clarke (2006) cho các đoạn nhật ký ẩn danh dưới đây:",
      ...sanitizedEntries.map(
        (e, i) =>
          `${i + 1}. [journalId="${e.journalId}" | studentCode="${e.studentCode}" | nguồn="${e.sourceLabel}"] "${e.content}"`
      ),
    ].join("\n");

    try {
      const response = await generateGeminiContent(
        ai,
        "/api/ai/teacher/thematic-coding",
        prompt,
        {
          systemInstruction: `Bạn là trợ lí nghiên cứu giáo dục hỗ trợ giáo viên thực hiện phân tích chủ đề (thematic analysis theo Braun & Clarke, 2006) trên dữ liệu nhật ký ẩn danh của học sinh lớp 9.
Yêu cầu:
- Với mỗi mục nhật ký phù hợp, đề xuất 1–2 mã ban đầu ngắn gọn (codeLabel bằng tiếng Việt), nhóm vào chủ đề gợi ý (suggestedTheme), và trích chính xác nguyên văn câu minh chứng ngắn (evidenceQuote) từ nội dung đã cung cấp.
- Giữ đúng journalId, studentCode và sourceLabel từ dữ liệu đầu vào.
- Không bịa đặt trích dẫn ngoài văn bản cung cấp.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    journalId: { type: Type.STRING },
                    studentCode: { type: Type.STRING },
                    sourceLabel: { type: Type.STRING },
                    codeLabel: {
                      type: Type.STRING,
                      description: "Tên mã ban đầu ngắn gọn bằng tiếng Việt.",
                    },
                    suggestedTheme: {
                      type: Type.STRING,
                      description: "Chủ đề khái quát gợi ý.",
                    },
                    evidenceQuote: {
                      type: Type.STRING,
                      description: "Câu trích dẫn nguyên văn làm minh chứng.",
                    },
                  },
                  required: [
                    "journalId",
                    "studentCode",
                    "sourceLabel",
                    "codeLabel",
                    "suggestedTheme",
                    "evidenceQuote",
                  ],
                },
              },
            },
            required: ["items"],
          },
        }
      );

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({
        items: Array.isArray(parsed.items) ? parsed.items : [],
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(
        `Gemini /api/ai/teacher/thematic-coding error [${formatted.code}]`,
        { detail: formatted.detail, err }
      );
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        detail: formatted.detail,
      });
    }
  });

  // 6. Student AI Tool: "Phân tích khám phá bản thân" (Holland + MBTI)
  app.post("/api/ai/student/interest-profile", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa trong Settings > Secrets.",
      });
      return;
    }

    const body = (req.body || {}) as {
      studentCode?: string;
      className?: string;
      mbtiType?: string;
      mbtiDetail?: {
        EI?: string;
        SN?: string;
        TF?: string;
        JP?: string;
      };
      mbtiPairs?: {
        pair?: string;
        label?: string;
        left?: string;
        right?: string;
        leftScore?: number;
        rightScore?: number;
        leftPercent?: number;
        rightPercent?: number;
        dominant?: string;
      }[];
      hollandCode?: string;
      hollandRanking?: { letter?: string; name?: string; score?: number }[];
      hollandTop?: { letter?: string; name?: string; score?: number }[];
      hollandTieNote?: string;
      mbtiTieNote?: string;
      answers?: { question?: string; choice?: string; choiceText?: string }[];
    };

    const cleanHollandList = (
      list: { letter?: string; name?: string; score?: number }[] | undefined
    ) =>
      Array.isArray(list)
        ? list
            .filter((item) => item && typeof item.name === "string")
            .slice(0, 6)
            .map((item) => ({
              letter: String(item.letter || "").slice(0, 1),
              name: String(item.name),
              score: Number(item.score) || 0,
            }))
        : [];

    const hollandRanking = cleanHollandList(body.hollandRanking);
    const hollandTop = cleanHollandList(body.hollandTop).slice(0, 3);

    if (hollandTop.length === 0) {
      res.status(400).json({
        error: "Chưa có kết quả Holland để phân tích. Vui lòng hoàn thành đủ 20 câu.",
      });
      return;
    }

    const code = (body.studentCode || "HS Ẩn danh").trim();
    const className = (body.className || "9").trim();
    const detail = body.mbtiDetail || {};
    const mbtiPairs = Array.isArray(body.mbtiPairs)
      ? body.mbtiPairs
          .filter((item) => item && typeof item.pair === "string")
          .slice(0, 4)
          .map((item) => ({
            pair: String(item.pair),
            label: String(item.label || item.pair),
            left: String(item.left || ""),
            right: String(item.right || ""),
            leftScore: Number(item.leftScore) || 0,
            rightScore: Number(item.rightScore) || 0,
            leftPercent: Number(item.leftPercent) || 0,
            rightPercent: Number(item.rightPercent) || 0,
            dominant: String(item.dominant || ""),
          }))
      : [];
    const answers = Array.isArray(body.answers)
      ? body.answers
          .filter(
            (item) =>
              item &&
              typeof item.question === "string" &&
              typeof item.choiceText === "string"
          )
          .slice(0, 20)
          .map((item) => ({
            question: String(item.question),
            choice: String(item.choice || ""),
            choiceText: String(item.choiceText),
          }))
      : [];

    const rankingLines = (hollandRanking.length > 0 ? hollandRanking : hollandTop)
      .map(
        (item, index) =>
          `${index + 1}. ${item.letter ? `${item.letter} – ` : ""}${item.name}: ${
            item.score
          } điểm`
      );
    const pairLines = mbtiPairs.map(
      (item) =>
        `${item.pair} (${item.label}): ${item.left} ${item.leftScore} (${item.leftPercent}%) – ${item.right} ${item.rightScore} (${item.rightPercent}%) → trội ${item.dominant}`
    );
    const answerLines = answers.map(
      (item, index) =>
        `${index + 1}. "${item.question}" → chọn ${item.choice}: "${item.choiceText}"`
    );

    const prompt = [
      `Bài trắc nghiệm 20 câu "Hứng thú nghề nghiệp" của học sinh ${anDanhHoa(
        code,
        code
      )} (lớp ${className}).`,
      `- Mã Holland 3 chữ cái: ${body.hollandCode || "chưa rõ"}`,
      `- Điểm 6 nhóm Holland xếp hạng: ${
        rankingLines.length > 0 ? rankingLines.join("; ") : "chưa rõ"
      }`,
      body.hollandTieNote ? `- Ghi chú xử lý bằng điểm Holland: ${body.hollandTieNote}` : "",
      `- Kiểu MBTI gợi ý: ${body.mbtiType || "chưa rõ"}`,
      `- Chi tiết 4 cặp MBTI: ${
        pairLines.length > 0 ? pairLines.join(" || ") : "chưa rõ"
      }`,
      `- Chữ trội từng cặp: EI=${detail.EI || "?"}, SN=${detail.SN || "?"}, TF=${
        detail.TF || "?"
      }, JP=${detail.JP || "?"}`,
      body.mbtiTieNote ? `- Ghi chú cặp MBTI cân bằng: ${body.mbtiTieNote}` : "",
      answerLines.length > 0
        ? `- Câu trả lời từng câu:\n${answerLines.join("\n")}`
        : "- Chưa có dữ liệu từng câu trả lời.",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const response = await generateGeminiContent(
        ai,
        "/api/ai/student/interest-profile",
        prompt,
        {
          systemInstruction: `Bạn là trợ lí hướng nghiệp cho học sinh lớp 9 trong ứng dụng La Bàn Lựa Chọn. Bạn nhận được CHÍNH bài làm của một học sinh và phải viết 5 khối nhận định riêng cho bài làm đó, bằng tiếng Việt, giọng khích lệ, khách quan, không áp đặt.
Tuyệt đối không dùng một đoạn mẫu chung: hãy gọi tên mã Holland 3 chữ cái, kiểu MBTI, điểm số, các nhóm nổi trội và ít nhất 1–2 lựa chọn cụ thể của chính em (ví dụ hoạt động em đã chọn) để giải thích.
Cấu trúc 5 khối:
- personality: 4–5 câu nêu kiểu MBTI 4 chữ cái và mã Holland 3 chữ cái; giải thích rõ mã được ghép từ những nhóm/chữ trội nào trong lựa chọn của em, kèm tỷ lệ 4 cặp MBTI. Nhắc rằng đây là công cụ quan sát, không phải nhãn cố định.
- interests: 4–5 câu về các nhóm hứng thú Holland nổi trội, điểm số, lựa chọn nổi bật của em và điều chúng gợi ý; nếu các nhóm bằng/sát điểm thì nói rõ để em biết mình còn đang khám phá.
- careerFit: 4–5 câu đối chiếu mã Holland + MBTI với các nhóm ngành, lĩnh vực nghề nghiệp và môi trường làm việc tương ứng, phù hợp lứa tuổi lớp 9 đang định hướng lộ trình THPT / GDTX / học nghề.
- advice: 4–5 câu nhận xét điểm mạnh và điểm cần lưu ý (khi điểm các nhóm sát nhau hoặc em còn phân vân), gợi ý cách tự kiểm chứng; giọng khích lệ, không áp đặt nhãn.
- environment: 4–5 câu gợi mở môi trường học tập, câu lạc bộ, môn học/hoạt động thực hành cụ thể và cách nối tiếp sang bước THU - LỌC - THỬ - CHỐT - ĐỒNG HÀNH trong ứng dụng.
Ràng buộc:
- Xưng "mình", gọi học sinh là "em". Mỗi khối là một đoạn văn liền mạch 4–5 câu, không dùng gạch đầu dòng.
- Không nói "em nên chọn…", không xếp hạng nghề, không chê nghề/trường nào.
- Không dùng từ "FOBO"; không bịa tên trường, học phí, điểm chuẩn, lương hay số liệu chưa có.
- Không chẩn đoán tâm lí, không dán nhãn cố định về con người em.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              personality: {
                type: Type.STRING,
                description:
                  "4–5 câu về kiểu MBTI, mã Holland và cách hình thành mã từ lựa chọn của em.",
              },
              interests: {
                type: Type.STRING,
                description:
                  "4–5 câu về nhóm hứng thú Holland nổi trội, điểm số và lựa chọn nổi bật.",
              },
              careerFit: {
                type: Type.STRING,
                description:
                  "4–5 câu đối chiếu nhóm ngành, lĩnh vực nghề nghiệp và môi trường làm việc phù hợp.",
              },
              advice: {
                type: Type.STRING,
                description:
                  "4–5 câu lời khuyên cá nhân hóa về điểm mạnh và điểm cần lưu ý.",
              },
              environment: {
                type: Type.STRING,
                description:
                  "4–5 câu gợi mở môi trường học tập, câu lạc bộ, môn học và bước khám phá tiếp theo.",
              },
            },
            required: [
              "personality",
              "interests",
              "careerFit",
              "advice",
              "environment",
            ],
          },
        }
      );

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({
        personality: parsed.personality || "",
        interests: parsed.interests || "",
        careerFit: parsed.careerFit || "",
        advice: parsed.advice || "",
        environment: parsed.environment || "",
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(
        `Gemini /api/ai/student/interest-profile error [${formatted.code}]`,
        { detail: formatted.detail, err }
      );
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        detail: formatted.detail,
      });
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  const isProd =
    process.env.NODE_ENV === "production" || process.env.RENDER === "true";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use("/api", (_req, res) => {
      res.status(404).json({ error: "Không tìm thấy endpoint API." });
    });
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const hasGeminiKey =
    Boolean(process.env.GEMINI_API_KEY) &&
    process.env.GEMINI_API_KEY!.trim().length >= 10 &&
    process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY";
  console.log(
    `[AI] model=${GEMINI_MODEL} (dự phòng: ${GEMINI_FALLBACK_MODELS.join(", ")}) · GEMINI_API_KEY=${hasGeminiKey ? "đã cấu hình" : "THIẾU"}`
  );
  app.listen(port, "0.0.0.0", () => {
    console.log(`La Bàn Lựa Chọn server running on http://0.0.0.0:${port}`);
  });
}

startServer();
