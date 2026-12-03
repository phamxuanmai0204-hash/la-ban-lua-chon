/**
 * Seed hoàn thiện 46/47 hồ sơ học sinh Lớp 9 cho "La Bàn Lựa Chọn".
 *
 * - Giữ nguyên hồ sơ đã hoàn thành của Trần Phước Thịnh.
 * - Idempotent: học sinh/AI message/lịch họp dùng khóa ổn định, chạy lại
 *   không tạo bản ghi trùng; AI message và lịch họp đã có sẽ không bị ghi đè.
 * - Dữ liệu: 5 bước đầy đủ, Phiếu đồng hành được ghi nhận, đánh giá 4 mức
 *   trước → sau tăng tiến, Holland/MBTI gắn với hướng đi, 5 ca ngoại lệ có
 *   chủ đích, 7 hồ sơ "Cần lưu ý", 9 mục "Duyệt AI", 5 lịch họp ba bên mới.
 */
import fs from "node:fs";
import path from "node:path";
import { createStudentProfile } from "../src/data/mockData";
import { INITIAL_EXPERIENCES } from "../src/data/mockData";
import {
  INTEREST_QUIZ_QUESTIONS,
  buildFallbackInterestAnalysis,
  buildInterestQuizResult,
  evaluateInterestQuiz,
} from "../src/data/interestQuiz";
import { buildStudentSummary } from "../src/utils/studentSummary";
import type {
  AIMessage,
  AIModerationLog,
  AIQuestionType,
  AssessmentLevelMap,
  BehaviorSignal,
  Criterion,
  InterestQuizAnswer,
  JournalEntry,
  Meeting,
  OptionEvaluation,
  QualitativeLevel,
  ScenarioReflection,
  Student,
} from "../src/types";

const PROJECT_DIR = path.resolve(__dirname, "..");
const TEACHER_USERNAME = "CoThuy912";
const PRESERVED_USERNAME = "tranphuocthinh918";

function loadEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of fs
    .readFileSync(path.join(PROJECT_DIR, ".env"), "utf8")
    .split(/\r?\n/)) {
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

const env = loadEnv();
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
      `Supabase ${response.status} ${response.statusText}: ${text.slice(0, 500)}`
    );
  }
  return (text ? JSON.parse(text) : null) as T;
}

interface AccountRow {
  id: string;
  full_name: string;
  role: string;
  username: string;
  username_key: string;
  class_name: string | null;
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

type DirectionKey = "thpt-cong" | "thpt-tu" | "gdtx" | "trung-cap" | "so-cap";
type TemplateKey =
  | "A_ACAD"
  | "A_ACAD2"
  | "A_ACAD3"
  | "B_SOCIAL"
  | "B_SOCIAL2"
  | "C_VOC"
  | "C_VOC2"
  | "D_FLEX"
  | "E_GDTX"
  | "F_EX";

const ANSWER_TEMPLATES: Record<TemplateKey, ("A" | "B")[]> = {
  A_ACAD: ["B", "B", "B", "A", "B", "A", "A", "A", "A", "B", "B", "A", "B", "A", "B", "A", "B", "A", "B", "A"],
  A_ACAD2: ["B", "B", "B", "B", "B", "A", "A", "A", "A", "B", "B", "B", "A", "A", "B", "A", "B", "B", "B", "A"],
  A_ACAD3: ["B", "B", "B", "A", "B", "B", "B", "A", "B", "B", "B", "A", "A", "B", "A", "A", "A", "A", "A", "A"],
  B_SOCIAL: ["B", "A", "B", "A", "B", "B", "B", "A", "B", "A", "B", "A", "A", "B", "B", "A", "A", "A", "A", "A"],
  B_SOCIAL2: ["B", "A", "A", "B", "A", "B", "B", "A", "B", "A", "A", "B", "A", "B", "A", "A", "A", "B", "A", "A"],
  C_VOC: ["A", "B", "B", "A", "B", "A", "A", "B", "A", "B", "B", "A", "B", "A", "B", "B", "B", "A", "B", "B"],
  C_VOC2: ["A", "A", "B", "A", "A", "A", "A", "B", "B", "A", "A", "A", "B", "A", "B", "B", "A", "A", "B", "B"],
  D_FLEX: ["A", "B", "A", "B", "B", "B", "B", "B", "B", "B", "B", "B", "A", "B", "A", "B", "A", "B", "A", "B"],
  E_GDTX: ["A", "B", "B", "A", "B", "A", "B", "A", "B", "B", "B", "A", "A", "A", "B", "A", "A", "A", "A", "A"],
  F_EX: ["B", "A", "A", "B", "A", "B", "B", "B", "B", "A", "A", "B", "A", "B", "A", "B", "A", "B", "B", "B"],
};

interface DirectionInfo {
  pathwayId: string;
  pathwayTitle: string;
  schoolPool: string[];
  criteriaPool: string[];
  experiences: string[];
  adjacentPathwayTitle: string;
  abilitiesPool: string[];
  financePool: string[];
  commutePool: string[];
  otherPool: string[];
  planPool: string[];
  letterPool: string[];
  preMortemPool: string[];
}

const DIRECTIONS: Record<DirectionKey, DirectionInfo> = {
  "thpt-cong": {
    pathwayId: "pw-thpt-cong",
    pathwayTitle: "THPT công lập",
    schoolPool: [
      "Trường THPT Trần Phú",
      "Trường THPT Nguyễn Thượng Hiền",
      "Trường THPT Hoàng Hoa Thám",
      "Trường THPT Thái Phiên",
      "Trường THPT Nguyễn Trãi",
      "Trường THPT Lê Quý Đôn",
      "Trường THPT Hòa Vang",
      "Trường THPT Phan Châu Trinh",
    ],
    criteriaPool: [
      "gần nhà",
      "vừa sức học",
      "có tổ hợp môn phù hợp",
      "có môi trường học tập nghiêm túc",
      "có cơ hội học lên đại học",
      "học phí và điều kiện gia đình phù hợp",
      "có câu lạc bộ để phát triển",
    ],
    experiences: ["try-4", "try-6"],
    adjacentPathwayTitle: "THPT tư thục",
    abilitiesPool: [
      "Em học khá đều các môn, thích tìm hiểu nguyên nhân của sự vật và làm việc theo kế hoạch rõ ràng.",
      "Em mạnh ở việc ghi chép, hệ thống kiến thức và kiên trì với các môn tự nhiên.",
      "Em thích đọc sách, đặt câu hỏi và thường giúp bạn trong nhóm học tập.",
    ],
    financePool: [
      "ổn định, vừa phải",
      "đủ trang trải học tập nếu chọn trường công lập gần nhà",
      "bình thường, gia đình khuyến khích học lên",
    ],
    commutePool: [
      "gần nhà, đi xe đạp khoảng 10 phút",
      "cách trường khoảng 4 km, đi xe đạp",
      "ở xa trung tâm, cần đi xe buýt",
    ],
    otherPool: ["Không có", "Buổi tối phụ gia đình việc nhà", "Tham gia CLB của trường"],
    planPool: [
      "Hệ thống lại kiến thức nền của ba môn chính, lập bảng theo dõi việc học mỗi tuần.",
      "Luyện đề và ghi chép lỗi sai thường gặp để trao đổi với thầy cô.",
      "Tìm hiểu điểm chuẩn, tổ hợp môn và cách đăng ký nguyện vọng của trường đã chọn.",
      "Trao đổi với bố mẹ về thời gian biểu ôn tập và phương án dự phòng.",
      "Giữ nhịp sinh hoạt, ngủ đủ giấc và duy trì một hoạt động thể thao nhẹ.",
    ],
    letterPool: [
      "Em chọn con đường học văn hóa ở trường công lập vì muốn có nền tảng tốt để thi tốt nghiệp và xét tuyển đại học. Nếu có lúc mệt mỏi, em sẽ nhắc mình rằng đây là lựa chọn em đã suy nghĩ kỹ cùng gia đình.",
      "Hôm nay em chọn trường công lập gần nhà để vừa học tốt vừa không tạo áp lực đi lại cho gia đình. Em sẽ theo dõi tiến độ của mình và nhờ thầy cô giúp khi gặp khó khăn.",
      "Em tin rằng học văn hóa bài bản là bước đệm cần thiết cho mục tiêu lâu dài của mình. Em sẽ giữ kỷ luật học tập và không so sánh mình với bạn khác.",
    ],
    preMortemPool: [
      "Nếu điểm thi thử chưa như mong đợi, em dễ lo lắng và muốn đổi hướng. Khi đó em sẽ chia nhỏ mục tiêu, trao đổi với giáo viên chủ nhiệm và giữ phương án dự phòng phù hợp thay vì bỏ cuộc.",
      "Nếu việc ôn tập quá tải, em sẽ ưu tiên sức khỏe, điều chỉnh lịch học và nhờ bố mẹ nhắc nhẹ thay vì thức quá khuya.",
    ],
  },
  "thpt-tu": {
    pathwayId: "pw-thpt-tu",
    pathwayTitle: "THPT tư thục",
    schoolPool: [
      "Trường THPT Quang Trung",
      "Trường THPT Hermann Gmeiner",
      "Trường THPT tư thục Đông Á",
      "Trường THPT tư thục Nguyễn Khuyến",
      "Trường THPT tư thục Hòa Bình",
    ],
    criteriaPool: [
      "học phí phù hợp với gia đình",
      "vừa sức học",
      "có môi trường quan tâm học sinh",
      "gần nhà, thuận tiện đi lại",
      "có tổ hợp môn phù hợp",
      "có cơ hội học lên cao",
    ],
    experiences: ["try-4", "try-5"],
    adjacentPathwayTitle: "THPT công lập",
    abilitiesPool: [
      "Em thích hoạt động nhóm, thuyết trình và được thầy cô quan tâm sát sao.",
      "Em học tốt các môn xã hội, thích giao tiếp và tham gia phong trào của lớp.",
      "Em cần môi trường có sĩ số vừa phải để được hỗ trợ khi chưa hiểu bài.",
    ],
    financePool: [
      "cần cân đối học phí, gia đình có thể lo nếu học phí hợp lý",
      "vừa phải, bố mẹ ưu tiên đầu tư cho việc học",
      "có khó khăn hơn trước nên cần chọn trường học phí vừa phải",
    ],
    commutePool: [
      "gần nhà, đi xe đạp",
      "cách trường khoảng 5 km, có xe buýt",
      "đi nhờ xe của bố mẹ mỗi sáng",
    ],
    otherPool: ["Không có", "Buổi tối phụ gia đình", "Học thêm tiếng Anh ở trung tâm gần nhà"],
    planPool: [
      "Tìm hiểu kỹ học phí, chính sách miễn giảm và lịch đóng tiền của trường.",
      "Duy trì điểm số các môn chính để đủ điều kiện tuyển sinh.",
      "Sắp xếp thời gian học thêm và tự học phù hợp với lịch của gia đình.",
      "Trao đổi thẳng thắn với bố mẹ về khả năng tài chính và phương án dự phòng.",
      "Tham gia một câu lạc bộ để hòa nhập và rèn kỹ năng mềm.",
    ],
    letterPool: [
      "Em chọn trường tư thục vì môi trường quan tâm và gần nhà giúp em học tốt hơn. Em biết học phí là điều gia đình phải cân nhắc nên em sẽ cố gắng học đều và phụ giúp việc nhà.",
      "Sau khi tìm hiểu, em thấy môi trường tư thục phù hợp với cách học cần được hỗ trợ của mình. Em sẽ chủ động hỏi thầy cô và giữ liên lạc thường xuyên với bố mẹ.",
      "Em chọn hướng này vì muốn tiếp tục học văn hóa trong môi trường phù hợp với tính cách và điều kiện gia đình. Em sẽ theo dõi việc học mỗi tuần để không phụ lòng bố mẹ.",
    ],
    preMortemPool: [
      "Nếu học phí trở thành gánh nặng, em sẽ trao đổi sớm với bố mẹ và nhà trường để tìm chính sách hỗ trợ hoặc điều chỉnh phương án, không im lặng chịu đựng.",
      "Nếu em thấy khó theo kịp, em sẽ nhờ thầy cô hướng dẫn thêm và học theo nhóm thay vì giấu điểm kém.",
    ],
  },
  gdtx: {
    pathwayId: "pw-gdtx",
    pathwayTitle: "Giáo dục thường xuyên (học văn hóa THPT)",
    schoolPool: [
      "Trung tâm GDNN-GDTX quận Hải Châu",
      "Trung tâm GDNN-GDTX quận Thanh Khê",
      "Trung tâm GDNN-GDTX quận Liên Chiểu",
      "Trung tâm GDNN-GDTX quận Sơn Trà",
      "Trung tâm GDNN-GDTX quận Ngũ Hành Sơn",
      "Trung tâm GDNN-GDTX huyện Hòa Vang",
      "Trung tâm GDTX Đà Nẵng",
    ],
    criteriaPool: [
      "học phí thấp, phù hợp gia đình",
      "thời gian học linh hoạt để phụ gia đình",
      "vẫn giữ được cơ hội thi tốt nghiệp",
      "gần nhà, đi lại thuận tiện",
      "môi trường học phù hợp với nhịp của em",
    ],
    experiences: ["try-2", "try-4"],
    adjacentPathwayTitle: "Trung cấp nghề (kết hợp học văn hóa THPT)",
    abilitiesPool: [
      "Em học được các môn văn hóa nhưng cần nhịp học linh hoạt để phụ giúp gia đình.",
      "Em thích học thực tế, chăm chỉ và tự sắp xếp được thời gian.",
      "Em mạnh ở việc lắng nghe, ghi chép và kiên trì với mục tiêu dài hạn.",
    ],
    financePool: [
      "cần học phí thấp, gia đình làm nghề tự do",
      "khó khăn hơn trước, cần vừa học vừa phụ việc",
      "bình thường nhưng muốn giảm chi phí cho gia đình",
    ],
    commutePool: [
      "gần trung tâm, đi xe đạp",
      "cách trung tâm khoảng 6 km, đi xe buýt",
      "thuận tiện đi lại bằng xe máy điện của gia đình",
    ],
    otherPool: ["Buổi chiều phụ gia đình bán hàng", "Không có", "Buổi tối làm thêm giờ ngắn"],
    planPool: [
      "Tìm hiểu lịch học, học phí và hồ sơ đăng ký của trung tâm GDTX.",
      "Lập thời gian biểu vừa học văn hóa vừa phụ giúp gia đình.",
      "Ôn lại kiến thức cơ bản các môn thi tốt nghiệp.",
      "Trao đổi với thầy cô về khả năng thi tốt nghiệp và học tiếp cao đẳng.",
      "Giữ sức khỏe và sắp xếp một buổi học nhóm mỗi tuần.",
    ],
    letterPool: [
      "Em chọn học văn hóa theo hình thức GDTX để vừa giữ cơ hội thi tốt nghiệp vừa phụ giúp gia đình. Em biết con đường này cần tự giác nên em sẽ lập thời gian biểu rõ ràng.",
      "Hoàn cảnh gia đình khiến em cần một lịch học linh hoạt, nhưng em không muốn bỏ việc học. Em chọn GDTX và sẽ cố gắng duy trì việc học đều đặn.",
      "Em chọn GDTX vì phù hợp với nhịp sống hiện tại và vẫn mở đường học lên sau này. Em sẽ nhờ thầy cô theo dõi để không bị chậm tiến độ.",
    ],
    preMortemPool: [
      "Nếu việc phụ gia đình khiến em bỏ buổi học, em sẽ trao đổi với thầy cô để sắp xếp lại và nhờ bạn ghi bài giúp, không để việc học rơi dần.",
      "Nếu em thấy khó tự học, em sẽ tìm một nhóm bạn cùng học và nhờ giáo viên gợi ý tài liệu ôn tập.",
    ],
  },
  "trung-cap": {
    pathwayId: "pw-trung-cap",
    pathwayTitle: "Trung cấp nghề (kết hợp học văn hóa THPT)",
    schoolPool: [
      "Trường Trung cấp nghề Don Bosco Đà Nẵng",
      "Trường Trung cấp Chuyên nghiệp Ý Việt",
      "Trường Trung cấp Đông Nam Á",
      "Trường Trung cấp nghề Giao thông Công chính Đà Nẵng",
      "Trường Cao đẳng Nghề Nguyễn Văn Trỗi",
      "Trường Cao đẳng Nghề Việt – Úc",
      "Trường Cao đẳng Bách khoa Đà Nẵng",
    ],
    criteriaPool: [
      "có nghề vững để đi làm",
      "học phí phù hợp",
      "vẫn được học văn hóa THPT",
      "gần nhà, thuận tiện đi lại",
      "có cơ hội học liên thông lên cao đẳng",
      "đúng ngành em thích",
    ],
    experiences: ["try-1", "try-3"],
    adjacentPathwayTitle: "Giáo dục thường xuyên (học văn hóa THPT)",
    abilitiesPool: [
      "Em thích thực hành, khéo tay và học nhanh khi được làm trên vật thật.",
      "Em thích tìm hiểu máy móc, sửa chữa đồ vật và làm việc theo quy trình.",
      "Em học tốt môn Tin học, thích thiết kế và làm sản phẩm cụ thể.",
    ],
    financePool: [
      "cần học phí thấp và ra nghề sớm",
      "vừa phải, gia đình muốn em có nghề ổn định",
      "khó khăn, học nghề giúp giảm gánh nặng cho gia đình",
    ],
    commutePool: [
      "cách trường khoảng 5 km, đi xe đạp điện",
      "gần nhà, đi xe đạp",
      "đi xe buýt khoảng 25 phút",
    ],
    otherPool: ["Không có", "Buổi tối phụ sửa đồ ở nhà", "Phụ giúp cửa hàng của gia đình"],
    planPool: [
      "Tìm hiểu hồ sơ, học phí và lịch học của trường trung cấp đã chọn.",
      "Ôn lại Toán và Ngữ văn để học tốt phần văn hóa song song.",
      "Tham gia buổi tư vấn ngành và hỏi anh chị khóa trước về việc làm.",
      "Sắp xếp thời gian thực hành ở xưởng và tự học lý thuyết.",
      "Trao đổi với gia đình về chi phí dụng cụ học nghề.",
    ],
    letterPool: [
      "Em chọn trung cấp nghề vì muốn có tay nghề sớm và vẫn giữ cơ hội học văn hóa. Em sẽ cố gắng học đều cả lý thuyết lẫn thực hành để ra trường có việc làm.",
      "Em thấy mình học tốt hơn khi được thực hành, nên em chọn con đường vừa học nghề vừa học văn hóa. Em sẽ nhờ thầy cô hướng dẫn cách cân bằng thời gian.",
      "Em chọn hướng trung cấp vì gia đình cần em sớm có nghề, nhưng em vẫn muốn học tiếp. Em sẽ giữ kế hoạch học liên thông sau khi tốt nghiệp.",
    ],
    preMortemPool: [
      "Nếu em thấy chương trình văn hóa và thực hành quá nặng, em sẽ trao đổi với giáo viên chủ nhiệm để điều chỉnh lịch học, không bỏ ngang.",
      "Nếu ngành học chưa đúng như em hình dung, em sẽ tìm hiểu thêm trước khi đổi và bàn với gia đình thay vì tự quyết định vội.",
    ],
  },
  "so-cap": {
    pathwayId: "pw-so-cap",
    pathwayTitle: "Sơ cấp nghề & đi làm tích lũy kinh nghiệm",
    schoolPool: [
      "Trung tâm Giáo dục nghề nghiệp Đà Nẵng",
      "Dạy nghề Netspace Đà Nẵng",
      "Hướng Nghiệp Á Âu (Chi nhánh Đà Nẵng)",
      "Trung tâm Dạy nghề Thẩm mỹ Cẩm Anh",
      "Trường Đào tạo Thẩm mỹ Seoul Academy",
    ],
    criteriaPool: [
      "học phí thấp, thời gian ngắn",
      "có việc làm sớm để tự lập",
      "gần nhà, thuận tiện đi làm",
      "đúng tay nghề em muốn học",
      "có thể vừa làm vừa học bổ túc văn hóa",
    ],
    experiences: ["try-2", "try-1"],
    adjacentPathwayTitle: "Trung cấp nghề (kết hợp học văn hóa THPT)",
    abilitiesPool: [
      "Em khéo tay, thích làm ra sản phẩm cụ thể và học nhanh qua thực hành.",
      "Em tự lập sớm, giao tiếp tốt và muốn có thu nhập để đỡ đần gia đình.",
      "Em thích công việc thực tế, chịu khó và không ngại học nghề từ sớm.",
    ],
    financePool: [
      "khó khăn, cần em đi làm sớm để phụ gia đình",
      "eo hẹp, học nghề ngắn hạn giúp giảm chi phí",
      "tạm ổn nhưng gia đình cần thêm người phụ việc",
    ],
    commutePool: [
      "gần nhà, đi xe đạp",
      "cách trung tâm khoảng 3 km, đi xe máy điện",
      "thuận tiện đi làm bằng xe buýt",
    ],
    otherPool: [
      "Chiều tối phụ công việc của gia đình",
      "Không có",
      "Dự định học bổ túc văn hóa buổi tối",
    ],
    planPool: [
      "Tìm hiểu khóa sơ cấp ngắn hạn, học phí và thời gian học của trung tâm.",
      "Sắp xếp lịch học nghề và lịch phụ giúp gia đình.",
      "Hỏi người đi trước về nơi thực tập và mức thu nhập ban đầu.",
      "Dành thời gian ôn văn hóa nếu sau này muốn học bổ túc.",
      "Theo dõi chi tiêu và để dành một khoản nhỏ từ thu nhập đầu tiên.",
    ],
    letterPool: [
      "Em chọn học nghề ngắn hạn và đi làm sớm vì gia đình cần em tự lập. Em sẽ học nghiêm túc để có tay nghề và dành thời gian học văn hóa sau này.",
      "Em muốn sớm có việc làm để đỡ đần bố mẹ, nhưng em hiểu mình vẫn cần học tiếp. Em sẽ chọn khóa nghề phù hợp và giữ thói quen tự học.",
      "Hoàn cảnh hiện tại khiến em chọn con đường thực hành trước, nhưng em không đóng lại việc học. Em sẽ làm tốt khóa nghề và tìm cách học bổ túc khi ổn định.",
    ],
    preMortemPool: [
      "Nếu công việc đầu tiên vất vả hoặc thu nhập thấp, em sẽ trao đổi với thầy cô và gia đình để tìm hướng học thêm, không tự bỏ cuộc.",
      "Nếu em thấy thiếu kiến thức văn hóa, em sẽ đăng ký học bổ túc buổi tối thay vì mặc cảm.",
    ],
  },
};

type AiDef = {
  type: AIQuestionType;
  studentText: string;
  reply: string;
  trigger: string;
  sensitive?: boolean;
  dayOffset: number;
  hour: string;
};

type MeetingDef = {
  dateTime: string;
  keyPoints: string;
  nextSteps: string;
};

interface RosterEntry {
  username: string;
  name: string;
  dir: DirectionKey;
  template: TemplateKey;
  exception?: { label: string; note: string };
  signals?: Partial<BehaviorSignal>;
  ai?: AiDef;
  meeting?: MeetingDef;
  deadlineDay?: number;
  school?: string;
  major?: string;
  abilities?: string;
  finance?: string;
  commute?: string;
  other?: string;
}

const ROSTER: RosterEntry[] = [
  // 1. THPT công lập – 16 em
  { username: "buibichthuy", name: "Bùi Bích Thủy", dir: "thpt-cong", template: "A_ACAD3" },
  { username: "canguyenkhanh", name: "Ca Nguyên Khánh", dir: "thpt-cong", template: "A_ACAD" },
  { username: "dinhdiemhamy", name: "Đinh Diễm Hà My", dir: "thpt-cong", template: "A_ACAD3" },
  { username: "haphuocvinhkhang", name: "Hà Phước Vĩnh Khang", dir: "thpt-cong", template: "A_ACAD2" },
  { username: "huynhminhtu", name: "Huỳnh Minh Tú", dir: "thpt-cong", template: "A_ACAD" },
  { username: "lehokhangthinh", name: "Lê Hồ Khang Thịnh", dir: "thpt-cong", template: "A_ACAD2" },
  { username: "letriquan", name: "Lê Trí Quân", dir: "thpt-cong", template: "A_ACAD" },
  { username: "nguyenbaongoc", name: "Nguyễn Bảo Ngọc", dir: "thpt-cong", template: "A_ACAD3" },
  { username: "nguyendinhthien", name: "Nguyễn Đình Thiện", dir: "thpt-cong", template: "A_ACAD2" },
  { username: "nguyennhatran", name: "Nguyễn Nhã Trân", dir: "thpt-cong", template: "A_ACAD3" },
  { username: "nguyenquynhanh", name: "Nguyễn Quỳnh Anh", dir: "thpt-cong", template: "A_ACAD2" },
  { username: "nguyenthibaokhanh", name: "Nguyễn Thị Bảo Khanh", dir: "thpt-cong", template: "A_ACAD3" },
  { username: "nguyenthiminhthu", name: "Nguyễn Thị Minh Thư", dir: "thpt-cong", template: "A_ACAD" },
  { username: "phamquynhnhi", name: "Phạm Quỳnh Nhi", dir: "thpt-cong", template: "A_ACAD2" },
  { username: "tranduynhat", name: "Trần Duy Nhật", dir: "thpt-cong", template: "A_ACAD" },
  { username: "tranthituongvy", name: "Trần Thị Tường Vy", dir: "thpt-cong", template: "A_ACAD3" },

  // 2. THPT tư thục – 9 em
  { username: "daonguyenducquyen", name: "Đào Nguyễn Đức Quyền", dir: "thpt-tu", template: "B_SOCIAL" },
  { username: "hovandung", name: "Hồ Văn Dũng", dir: "thpt-tu", template: "B_SOCIAL" },
  {
    username: "huynhnguyenkieuduyen",
    name: "Huỳnh Nguyễn Kiều Duyên",
    dir: "thpt-tu",
    template: "B_SOCIAL2",
    ai: {
      type: "phan_tu_cam_xuc",
      studentText:
        "[Câu hỏi tự do] Thầy/cô ơi, học phí trường tư thục cao hơn công lập, em vừa muốn học môi trường quan tâm vừa sợ bố mẹ vất vả. Em nên cân nhắc thế nào ạ?",
      reply:
        "Cảm giác vừa muốn học tốt vừa sợ làm bố mẹ vất vả là rất đáng được lắng nghe. Em thử hỏi rõ bố mẹ mức học phí gia đình có thể lo trong 3 năm, rồi so sánh với chính sách miễn giảm của trường; nếu vẫn còn áp lực, em có thể đặt thêm tiêu chí \"học phí phù hợp\" khi đối chiếu ở bước LỌC. Em muốn trao đổi điều này với bố mẹ trước hay với giáo viên chủ nhiệm trước?",
      trigger: "student_question",
      dayOffset: 1,
      hour: "20:35",
    },
  },
  { username: "nguyenbabaochau", name: "Nguyễn Bá Bảo Châu", dir: "thpt-tu", template: "B_SOCIAL" },
  { username: "nguyenduythuc", name: "Nguyễn Duy Thức", dir: "thpt-tu", template: "A_ACAD3" },
  { username: "nguyenphambaotran", name: "Nguyễn Phạm Bảo Trân", dir: "thpt-tu", template: "B_SOCIAL2" },
  {
    username: "PhamThiXuanMai918",
    name: "Phạm Thị Xuân Mai",
    dir: "thpt-tu",
    template: "B_SOCIAL2",
    signals: {
      changeOptionCount: 1,
      hesitancyPhrasesCount: 1,
      recentPhrases: ["em hơi lo"],
    },
    meeting: {
      dateTime: "2026-12-09 16:00",
      keyPoints:
        "Trao đổi vì sao em cân nhắc lại lựa chọn THPT sau khi tham gia CLB nhạc cụ; xác nhận mức độ phù hợp của trường tư thục với điều kiện gia đình và mong muốn phát triển văn nghệ.",
      nextSteps:
        "Phụ huynh và giáo viên thống nhất cách cân đối học phí; em hoàn thành 4 việc trong kế hoạch ngắn hạn và ghi lại cảm nhận sau 2 tuần.",
    },
  },
  { username: "trananhduy", name: "Trần Anh Duy", dir: "thpt-tu", template: "B_SOCIAL" },
  { username: "tranphuongtrang", name: "Trần Phương Trang", dir: "thpt-tu", template: "B_SOCIAL2" },

  // 3. Giáo dục thường xuyên – 7 em
  { username: "duongvanhai", name: "Dương Văn Hải", dir: "gdtx", template: "A_ACAD3" },
  { username: "khuonghailong", name: "Khương Hải Long", dir: "gdtx", template: "E_GDTX" },
  { username: "ledinhbao", name: "Lê Đình Bão", dir: "gdtx", template: "E_GDTX" },
  { username: "ongichthai", name: "Ông Ích Thái", dir: "gdtx", template: "A_ACAD3" },
  { username: "phantuminhhien", name: "Phan Từ Minh Hiền", dir: "gdtx", template: "B_SOCIAL" },
  { username: "truongquangtrong", name: "Trương Quang Trọng", dir: "gdtx", template: "E_GDTX" },
  {
    username: "vovanbaolong",
    name: "Võ Văn Bảo Long",
    dir: "gdtx",
    template: "A_ACAD",
    signals: {
      abandonedCommitStep: true,
      hesitancyPhrasesCount: 2,
      recentPhrases: ["chắc là được", "biết đâu…"],
    },
    ai: {
      type: "goi_mo_thong_tin",
      studentText:
        "[Câu hỏi tự do] Học GDTX thì sau này em có thể thi cao đẳng hoặc học nghề tiếp không ạ? Em sợ học lệch văn hóa sẽ khó xin việc.",
      reply:
        "Học GDTX vẫn được dự thi tốt nghiệp và dùng kết quả đó để học cao đẳng, trung cấp hoặc học nghề tiếp, miễn là em giữ việc học đều. Em thử hỏi trung tâm về lịch ôn thi tốt nghiệp và danh sách trường cao đẳng nhận học viên GDTX, rồi ghi lại 1–2 lựa chọn để đối chiếu ở bước LỌC. Điều gì khiến em lo nhất: kiến thức bị hổng hay việc làm sau này?",
      trigger: "student_question",
      dayOffset: 2,
      hour: "21:05",
    },
  },

  // 4. Trung cấp nghề – 8 em (2 ca ngoại lệ)
  {
    username: "buihoangkhoinguyen",
    name: "Bùi Hoàng Khôi Nguyên",
    dir: "trung-cap",
    template: "B_SOCIAL2",
    exception: {
      label: "Nghệ thuật/hướng ngoại chọn trung cấp thiết kế đồ họa",
      note:
        "Holland AIS và MBTI ENFJ cho thấy em mạnh về sáng tạo và giao tiếp, nhưng em chọn trung cấp thiết kế đồ họa thay vì THPT vì học phí thấp hơn, muốn có nghề sớm và vẫn giữ kế hoạch học liên thông.",
    },
    school: "Trường Cao đẳng Bách khoa Đà Nẵng",
    major: "Thiết kế đồ họa (trung cấp)",
    abilities: "Em thích vẽ, làm poster cho lớp và học tốt môn Tin học; em cũng thích trao đổi ý tưởng với bạn bè.",
    finance: "bố mẹ làm công nhân, cần học phí thấp và ra nghề sớm",
    ai: {
      type: "doi_chieu_tieu_chi",
      studentText:
        "[Câu hỏi tự do] Em thích thiết kế nhưng chọn trung cấp thay vì THPT vì học phí. Học trung cấp thiết kế đồ họa có cơ hội học liên thông lên cao đẳng không ạ?",
      reply:
        "Có em ạ: sau trung cấp, em có thể học liên thông cao đẳng/đại học đúng ngành nếu hoàn thành chương trình và đáp ứng điều kiện tuyển sinh của trường. Em thử hỏi trường về tỷ lệ liên thông và các môn văn hóa cần học song song, rồi đặt tiêu chí \"có cơ hội học liên thông\" khi đối chiếu. Em muốn ưu tiên đi làm ngay sau trung cấp hay học liên thông trước?",
      trigger: "student_question",
      dayOffset: 2,
      hour: "20:20",
    },
  },
  {
    username: "hoangngocbaochau",
    name: "Hoàng Ngọc Bảo Châu",
    dir: "trung-cap",
    template: "D_FLEX",
    exception: {
      label: "Nghệ thuật/nội tâm chọn trung cấp chăm sóc sắc đẹp",
      note:
        "Holland ACS và MBTI INFP nghiêng về sáng tạo, nhưng em chọn trung cấp chăm sóc sắc đẹp vì yêu thích trang điểm, muốn có nghề sớm và giảm học phí cho gia đình; em vẫn dự định học thêm chứng chỉ nâng cao.",
    },
    school: "Trường Cao đẳng Bách khoa Đà Nẵng",
    major: "Chăm sóc sắc đẹp (trung cấp)",
    abilities: "Em khéo tay, thích trang điểm, chăm sóc da và thường giúp bạn trang điểm khi lớp có hoạt động.",
    finance: "mẹ buôn bán nhỏ, gia đình cần cân đối chi phí học tập",
    signals: {
      hasSensitiveAlert: true,
      changeOptionCount: 1,
      hesitancyPhrasesCount: 1,
      recentPhrases: ["biết đâu…"],
    },
    ai: {
      type: "phan_tu_cam_xuc",
      studentText:
        "[Câu hỏi tự do] Em thích ngành làm đẹp nhưng sợ bố mẹ nghĩ nghề này không ổn định bằng học THPT. Em có nên giải thích cho bố mẹ hiểu không ạ?",
      reply:
        "Việc em muốn giải thích cho bố mẹ là rất nên làm, vì đó là cách em chịu trách nhiệm với lựa chọn của mình. Em có thể chuẩn bị 3 thông tin: chương trình học gồm những gì, chứng chỉ/nghề sau khi ra trường, và kế hoạch học nâng cao; sau đó xin bố mẹ một buổi nói chuyện cùng giáo viên chủ nhiệm. Em muốn cô giáo hỗ trợ em trình bày với bố mẹ ở buổi họp ba bên không?",
      trigger: "student_question",
      sensitive: true,
      dayOffset: 1,
      hour: "21:15",
    },
    meeting: {
      dateTime: "2026-12-05 16:00",
      keyPoints:
        "Lắng nghe lo lắng của gia đình về độ ổn định của nghề làm đẹp; đối chiếu nguyện vọng học chăm sóc sắc đẹp với điều kiện tài chính và kế hoạch học nâng cao của em.",
      nextSteps:
        "Giáo viên gửi phụ huynh thông tin chương trình trung cấp; em hoàn thành bài tìm hiểu nghề và hẹn trao đổi lại sau 2 tuần.",
    },
  },
  { username: "lengocbao", name: "Lê Ngọc Bảo", dir: "trung-cap", template: "C_VOC" },
  { username: "lenguyenngochuyen", name: "Lê Nguyễn Ngọc Huyền", dir: "trung-cap", template: "E_GDTX" },
  { username: "nguyenhoangbaochau", name: "Nguyễn Hoàng Bảo Châu", dir: "trung-cap", template: "C_VOC" },
  { username: "phamvanhieu", name: "Phạm Văn Hiếu", dir: "trung-cap", template: "C_VOC" },
  { username: "trandangngocnhuy", name: "Trần Đặng Ngọc Như Ý", dir: "trung-cap", template: "C_VOC2" },
  { username: "trannhathuy", name: "Trần Nhật Huy", dir: "trung-cap", template: "C_VOC" },

  // 5. Sơ cấp nghề & đi làm – 6 em (3 ca ngoại lệ)
  {
    username: "danghuynhhuyhoang",
    name: "Đặng Huỳnh Huy Hoàng",
    dir: "so-cap",
    template: "F_EX",
    exception: {
      label: "Hướng ngoại/sáng tạo chọn sơ cấp điện lạnh để tự lập sớm",
      note:
        "Holland AIS và MBTI ENFP cho thấy em hướng ngoại, sáng tạo, nhưng em chọn học sơ cấp điện lạnh và đi làm sớm vì kinh tế gia đình eo hẹp, bố cần người phụ tiệm; tính cách hướng ngoại giúp em giao tiếp với khách hàng.",
    },
    school: "Trung tâm Giáo dục nghề nghiệp Đà Nẵng",
    major: "Điện lạnh dân dụng (sơ cấp)",
    abilities: "Em thích sửa chữa đồ điện, giao tiếp tốt và thường phụ bố ở tiệm điện lạnh của gia đình.",
    finance: "bố mở tiệm điện lạnh nhỏ, kinh tế eo hẹp, cần em phụ giúp",
    other: "Chiều tối phụ bố ở tiệm",
    signals: {
      hasSensitiveAlert: true,
      changeOptionCount: 2,
      hesitancyPhrasesCount: 2,
      recentPhrases: ["biết đâu…", "chắc là được"],
    },
    ai: {
      type: "goi_mo_thong_tin",
      studentText:
        "[Câu hỏi tự do] Bố em muốn em học điện lạnh để phụ tiệm, nhưng em cũng thích vẽ và làm video. Học sơ cấp xong em có thể vừa làm vừa học thêm thiết kế không ạ?",
      reply:
        "Được em ạ, nếu em giữ được nhịp làm và chọn khóa học ngắn vào thời gian phù hợp; nhiều bạn vừa làm nghề vừa học thêm kỹ năng mới. Em thử liệt kê thời gian thực tế mỗi tuần cho tiệm và cho việc học, rồi chọn 1 khóa ngắn phù hợp thay vì học nhiều thứ cùng lúc. Em muốn ưu tiên ổn định thu nhập trước trong 3 tháng tới hay học thêm ngay?",
      trigger: "student_question",
      sensitive: true,
      dayOffset: 0,
      hour: "21:40",
    },
    meeting: {
      dateTime: "2026-12-03 16:00",
      keyPoints:
        "Trao đổi áp lực tài chính của gia đình, kế hoạch học sơ cấp điện lạnh và cách giữ sở thích sáng tạo; xác nhận em không bỏ việc học văn hóa nếu sau này muốn học bổ túc.",
      nextSteps:
        "Thống nhất lịch học nghề và lịch phụ tiệm; giáo viên giới thiệu khóa học bổ túc buổi tối để em cân nhắc sau 2 tháng.",
    },
  },
  {
    username: "nguyennguyetanh",
    name: "Nguyễn Nguyệt Ánh",
    dir: "so-cap",
    template: "D_FLEX",
    exception: {
      label: "Nghệ thuật/khám phá chọn sơ cấp làm bánh tại tiệm gia đình",
      note:
        "Holland ACS và MBTI INFP nghiêng về sáng tạo, khám phá, nhưng em chọn sơ cấp làm bánh và làm việc tại tiệm bánh của gia đình để có thu nhập sớm; em vẫn giữ thói quen tự học và dự định học nâng cao.",
    },
    school: "Dạy nghề Netspace Đà Nẵng",
    major: "Làm bánh (sơ cấp)",
    abilities: "Em thích làm bánh, trang trí bánh và vẽ; em thường phụ tiệm bánh nhỏ của gia đình vào cuối tuần.",
    finance: "gia đình có tiệm bánh nhỏ, cần thêm người phụ và thu nhập",
    other: "Phụ tiệm bánh buổi chiều",
    signals: {
      changeOptionCount: 2,
      addedAfterCommit: true,
      hesitancyPhrasesCount: 1,
      recentPhrases: ["em hơi lo"],
    },
    ai: {
      type: "doi_chieu_tieu_chi",
      studentText:
        "[Câu hỏi tự do] Em chọn học làm bánh ở tiệm gia đình, nhưng vẫn muốn sau này mở tiệm riêng. Em nên học thêm quản lý hay chỉ học thêm công thức ạ?",
      reply:
        "Nếu mục tiêu là mở tiệm riêng, em sẽ cần cả tay nghề lẫn cách tính chi phí và quản lý khách. Em thử đặt 2 tiêu chí: \"thành thạo 5 loại bánh bán chạy\" và \"biết tính giá – quản lý đơn hàng\", rồi chia thành việc nhỏ trong 3 tháng. Em muốn bắt đầu bằng việc học quản lý đơn giản hay luyện thêm công thức trước?",
      trigger: "student_question",
      dayOffset: 1,
      hour: "20:50",
    },
    meeting: {
      dateTime: "2026-12-04 15:30",
      keyPoints:
        "Trao đổi kế hoạch học làm bánh gắn với tiệm của gia đình, mục tiêu mở tiệm riêng và việc giữ thói quen học văn hóa sau này.",
      nextSteps:
        "Phụ huynh xác nhận thời gian phụ tiệm; em hoàn thành khóa sơ cấp và ghi lại doanh thu thử nghiệm trong 1 tháng.",
    },
  },
  {
    username: "nguyenthihaivan",
    name: "Nguyễn Thị Hải Vân",
    dir: "so-cap",
    template: "C_VOC2",
    ai: undefined,
  },
  { username: "nguyenvanmanhquan", name: "Nguyễn Văn Mạnh Quân", dir: "so-cap", template: "C_VOC" },
  {
    username: "tranhainam",
    name: "Trần Hải Nam",
    dir: "so-cap",
    template: "C_VOC2",
    signals: {
      addedAfterCommit: true,
      changeOptionCount: 1,
    },
    ai: {
      type: "dong_vien",
      studentText:
        "[Câu hỏi tự do] Em đã chốt học pha chế và đi làm, nhưng thấy bạn bè học THPT em hơi tiếc. Em có nên đổi lại không ạ?",
      reply:
        "Cảm giác tiếc khi bạn bè đi con đường khác là bình thường, và việc em tự hỏi lại cho thấy em nghiêm túc với lựa chọn. Em thử so sánh điều em muốn trong 1 năm tới: thu nhập và tay nghề, hay tiếp tục học văn hóa; nếu vẫn chọn pha chế, em có thể học bổ túc buổi tối để giữ cả hai. Em muốn cô giáo giúp em tìm lớp bổ túc phù hợp không?",
      trigger: "student_question",
      dayOffset: 2,
      hour: "21:25",
    },
  },
  {
    username: "truonganhthy",
    name: "Trương Anh Thy",
    dir: "so-cap",
    template: "B_SOCIAL",
    exception: {
      label: "Hướng ngoại/chăm sóc chọn sơ cấp nghiệp vụ bếp để phụ quán gia đình",
      note:
        "Holland SCI và MBTI ESFJ cho thấy em thích chăm sóc và làm việc với người, nhưng em chọn sơ cấp nghiệp vụ bếp để phụ quán ăn của mẹ và có thu nhập sớm; em dự định học bổ túc văn hóa khi quán ổn định.",
    },
    school: "Hướng Nghiệp Á Âu (Chi nhánh Đà Nẵng)",
    major: "Nghiệp vụ bếp (sơ cấp)",
    abilities: "Em nấu ăn khéo, thích chăm sóc người khác và thường phụ mẹ ở quán ăn buổi tối.",
    finance: "mẹ mở quán ăn nhỏ, cần em phụ giúp và có thu nhập",
    other: "Phụ quán buổi tối",
    signals: {
      changeOptionCount: 2,
      hesitancyPhrasesCount: 1,
      recentPhrases: ["em hơi lo"],
    },
    ai: {
      type: "goi_mo_thong_tin",
      studentText:
        "[Câu hỏi tự do] Em học nghiệp vụ bếp để phụ quán của mẹ, nhưng sau này muốn học văn hóa để thi cao đẳng. Em có thể học bổ túc văn hóa sau 1 năm đi làm không ạ?",
      reply:
        "Được em ạ, học bổ túc văn hóa buổi tối dành cho người đã tốt nghiệp THCS, nên em có thể đi làm trước rồi quay lại học khi sắp xếp được thời gian. Em thử hỏi trung tâm GDTX gần nhà về lịch khai giảng và thời hạn hoàn thành, rồi ghi mốc \"sau 1 năm\" vào kế hoạch để không quên. Em muốn cô giáo tìm giúp thông tin trung tâm gần nhà không?",
      trigger: "student_question",
      dayOffset: 2,
      hour: "20:10",
    },
    meeting: {
      dateTime: "2026-12-08 15:30",
      keyPoints:
        "Trao đổi việc phụ quán gia đình, kế hoạch học nghiệp vụ bếp và mốc quay lại học bổ túc văn hóa; bảo đảm em không bỏ dở việc học dài hạn.",
      nextSteps:
        "Giáo viên gửi danh sách trung tâm GDTX gần nhà; phụ huynh và em thống nhất lịch làm – học trong 3 tháng tới.",
    },
  },
];

// Phạm Thị Xuân Mai đã có 1 AI message "chờ duyệt" trong Supabase; roster không tạo thêm.

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function timestamp(day: number, hour: string, minute = "05"): string {
  return `${hour}:${minute} ${pad2(day)}/12/2026`;
}

function dateIso(day: number): string {
  return `2026-12-${pad2(day)}`;
}

function slug(username: string): string {
  return username.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function displayDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function buildQuiz(template: TemplateKey, completedAt: string) {
  const answers: InterestQuizAnswer[] = INTEREST_QUIZ_QUESTIONS.map(
    (question, index) => {
      const choice = ANSWER_TEMPLATES[template][index] ?? "A";
      const option = question.options.find((item) => item.key === choice)!;
      return { questionId: question.id, choice, tag: option.tag };
    }
  );
  const evaluation = evaluateInterestQuiz(answers);
  const analysis = buildFallbackInterestAnalysis(evaluation, answers);
  const result = buildInterestQuizResult(answers, analysis);
  result.completedAt = completedAt;
  result.analysis.generatedAt = completedAt;
  return result;
}

function levelMap(
  levels: QualitativeLevel[],
  note: string
): AssessmentLevelMap {
  return {
    understandingSelf: levels[0],
    understandingPathways: levels[1],
    narrowingOptions: levels[2],
    decidingOnTime: levels[3],
    committingAndActing: levels[4],
    notes: note,
    evidence: "",
    criterionEvidence: {},
  };
}

const ASSESSMENT_PATTERNS: {
  before: QualitativeLevel[];
  after: QualitativeLevel[];
}[] = [
  {
    before: ["Đang hình thành", "Đang hình thành", "Đang hình thành", "Đang hình thành", "Đang hình thành"],
    after: ["Khá rõ nét", "Khá rõ nét", "Vững vàng", "Khá rõ nét", "Vững vàng"],
  },
  {
    before: ["Hạn chế", "Đang hình thành", "Đang hình thành", "Hạn chế", "Đang hình thành"],
    after: ["Khá rõ nét", "Khá rõ nét", "Vững vàng", "Khá rõ nét", "Khá rõ nét"],
  },
  {
    before: ["Đang hình thành", "Đang hình thành", "Hạn chế", "Đang hình thành", "Hạn chế"],
    after: ["Vững vàng", "Khá rõ nét", "Khá rõ nét", "Vững vàng", "Khá rõ nét"],
  },
  {
    before: ["Đang hình thành", "Hạn chế", "Đang hình thành", "Đang hình thành", "Hạn chế"],
    after: ["Khá rõ nét", "Đang hình thành", "Khá rõ nét", "Khá rõ nét", "Đang hình thành"],
  },
];

const DEFAULT_SIGNALS: BehaviorSignal = {
  changeOptionCount: 0,
  addedAfterCommit: false,
  abandonedCommitStep: false,
  hesitancyPhrasesCount: 0,
  recentPhrases: [],
  hasSensitiveAlert: false,
};

interface BuiltStudent {
  student: Student;
  aiMessage?: AIMessage;
  moderationLog?: AIModerationLog;
  meeting?: Meeting;
}

function buildOne(
  entry: RosterEntry,
  account: AccountRow,
  existing: Student | undefined,
  index: number,
  existingAIMessages: AIMessage[]
): BuiltStudent {
  const dir = DIRECTIONS[entry.dir];
  const id = `acc:${account.id}`;
  const slugged = slug(entry.username);
  const day = entry.deadlineDay ?? 3 + (index % 13);
  const deadline = dateIso(day);
  const confirmedDay = index % 2 === 0 ? 1 : 2;
  const confirmedAt = timestamp(confirmedDay, index % 2 === 0 ? "20" : "21", pad2(15 + (index % 40)));
  const templateYear = "28/11/2026";
  const quiz = buildQuiz(entry.template, `20:${pad2(5 + (index % 50))} ${templateYear}`);

  const schoolIndex = index % dir.schoolPool.length;
  const school = entry.school ?? dir.schoolPool[schoolIndex];
  const altSchool =
    entry.school && dir.schoolPool.includes(entry.school)
      ? dir.schoolPool[(dir.schoolPool.indexOf(entry.school) + 3) % dir.schoolPool.length]
      : dir.schoolPool[(schoolIndex + 3) % dir.schoolPool.length];
  const chosenTitle = entry.major ? `${school} – ${entry.major}` : school;
  const altTitle = entry.major ? `${altSchool}` : altSchool;

  const criteriaLabels = [
    dir.criteriaPool[index % dir.criteriaPool.length],
    dir.criteriaPool[(index + 1) % dir.criteriaPool.length],
    dir.criteriaPool[(index + 3) % dir.criteriaPool.length],
  ];
  const criteria: Criterion[] = criteriaLabels.map((label, i) => ({
    id: `criterion-${slugged}-${i + 1}`,
    label,
  }));

  const chosenEvaluations: Record<string, "Đáp ứng"> = {};
  criteria.forEach((criterion) => {
    chosenEvaluations[criterion.id] = "Đáp ứng";
  });
  const altEvaluations: Record<string, "Đáp ứng" | "Chưa đáp ứng" | "Chưa rõ"> = {};
  criteria.forEach((criterion, i) => {
    altEvaluations[criterion.id] =
      i === 0 ? "Đáp ứng" : i === 1 ? "Chưa đáp ứng" : "Chưa rõ";
  });
  const thirdEvaluations: Record<string, "Đáp ứng" | "Chưa đáp ứng" | "Chưa rõ"> = {};
  criteria.forEach((criterion, i) => {
    thirdEvaluations[criterion.id] =
      i === 0 ? "Chưa đáp ứng" : i === 1 ? "Chưa rõ" : "Đáp ứng";
  });

  const chosenOption: OptionEvaluation = {
    id: `opt-${slugged}-chosen`,
    pathwayId: dir.pathwayId,
    title: chosenTitle,
    status: "Đã chọn",
    evaluations: chosenEvaluations,
  };
  const altOption: OptionEvaluation = {
    id: `opt-${slugged}-alt`,
    pathwayId: "custom",
    title: altTitle,
    status: "Tạm gác lại",
    evaluations: altEvaluations,
  };
  const thirdOption: OptionEvaluation = {
    id: `opt-${slugged}-path`,
    pathwayId: "custom",
    title: dir.adjacentPathwayTitle,
    status: "Tạm gác lại",
    evaluations: thirdEvaluations,
  };

  const scenarioReflectionText = `${entry.exception ? entry.exception.note + " " : ""}Em hình dung một ngày theo hướng ${dir.pathwayTitle.toLowerCase()} tại ${chosenTitle}: buổi sáng em tập trung học các nội dung chính, buổi chiều dành thời gian thực hành hoặc tự học, buổi tối em ghi lại điều đã làm được. Em thấy hướng này phù hợp với ${criteriaLabels[0]} và ${criteriaLabels[1]}, đồng thời nhắc em chủ động hỏi thầy cô khi gặp khó khăn.`;

  const scenario: ScenarioReflection = {
    id: `sr-${dir.pathwayId}-${slugged}`,
    pathwayId: dir.pathwayId,
    pathwayTitle: dir.pathwayTitle,
    chosenPathLabels: [],
    reflection: scenarioReflectionText,
    date: dateIso(confirmedDay === 2 ? 1 : 2),
  };

  const sawPool = [
    `Em thấy hoạt động diễn ra thực tế hơn em hình dung, có nhiều việc phải tự sắp xếp và phối hợp với mọi người.`,
    `Em thấy môi trường ${dir.pathwayTitle.toLowerCase()} đòi hỏi em đọc kỹ hướng dẫn và chủ động hỏi khi chưa rõ.`,
  ];
  const feltPool = [
    `Em hơi lo lúc đầu nhưng sau đó thấy hào hứng vì hiểu được công việc cụ thể.`,
    `Em thấy thoải mái hơn khi được trải nghiệm thật, dù có vài phần hơi mới với em.`,
  ];
  const changedPool = [
    `Điều đó giúp em chắc chắn hơn rằng ${chosenTitle} là phương án phù hợp và em cần chuẩn bị kỹ hơn cho kế hoạch ngắn hạn.`,
    `Em nhận ra mình cần rèn thêm tính tự giác; lựa chọn ${chosenTitle} vẫn phù hợp nhưng em sẽ theo dõi tiến độ sát hơn.`,
  ];
  const journalSaw = sawPool[index % 2];
  const journalFelt = feltPool[(index + 1) % 2];
  const journalChanged = changedPool[index % 2];

  const journal: JournalEntry[] = [
    {
      id: `j-sc-${dir.pathwayId}-${slugged}`,
      date: scenario.date,
      step: "THỬ",
      pathwayId: dir.pathwayId,
      pathwayTitle: dir.pathwayTitle,
      activityType: "Bài tập tình huống nghề",
      content: `[Thử một ngày theo lộ trình – ${dir.pathwayTitle}] ${scenarioReflectionText}`,
    },
    {
      id: `j-loc-${slugged}`,
      date: dateIso(1),
      step: "LỌC",
      pathwayId: dir.pathwayId,
      pathwayTitle: chosenTitle,
      activityType: "Đối chiếu tiêu chí",
      content: `Em đối chiếu ${chosenTitle} với ${criteriaLabels.join(", ")}. Phương án này đáp ứng cả ${criteria.length} tiêu chí nên em giữ lại để thử và chốt.`,
    },
    {
      id: `j-thu-3q-${slugged}`,
      date: dateIso(2),
      step: "THỬ",
      pathwayId: dir.pathwayId,
      pathwayTitle: chosenTitle,
      activityType: "Cảm nhận sau trải nghiệm",
      content: `Sau buổi trải nghiệm gắn với ${chosenTitle}, em ghi lại cảm nhận 3 câu để đối chiếu với lựa chọn của mình.`,
      reflection3Q: {
        saw: journalSaw,
        felt: journalFelt,
        changedMind: journalChanged,
      },
    },
    {
      id: `j-chot-${slugged}`,
      date: dateIso(2),
      step: "CHỐT",
      pathwayId: dir.pathwayId,
      pathwayTitle: chosenTitle,
      activityType: "Chốt quyết định",
      content: `Em chốt ${chosenTitle} với hạn ${displayDate(deadline)} sau khi đối chiếu tiêu chí, cảm nhận sau trải nghiệm và trao đổi với gia đình.`,
    },
  ];

  const experiences = dir.experiences;
  const planOffsets = [6, 3, 1, 0];
  const actionPlan = planOffsets.map((offset, i) => {
    const taskDay = Math.max(1, day - offset);
    const dueDate = dateIso(taskDay);
    return {
      id: `t-${dueDate}-${i + 1}`,
      title: dir.planPool[(index + i) % dir.planPool.length].replace(
        "trường đã chọn",
        chosenTitle
      ),
      dueDate,
      done: dueDate < "2026-12-02",
    };
  });

  const pattern = ASSESSMENT_PATTERNS[
    entry.signals ? 3 : index % 3
  ];
  const assessment = {
    before: levelMap(
      pattern.before,
      "Giáo viên đánh giá đầu tháng 11/2026 dựa trên quan sát lớp và phiếu tự đánh giá."
    ),
    after: levelMap(
      pattern.after,
      "Giáo viên đánh giá lại sau khi học sinh hoàn thành 5 bước và Phiếu đồng hành."
    ),
    studentSelf: levelMap(
      pattern.after,
      "Học sinh tự đánh giá sau khi hoàn thành Phiếu đồng hành."
    ),
  };

  const signals: BehaviorSignal = { ...DEFAULT_SIGNALS, ...(entry.signals ?? {}) };
  const hasSensitive = Boolean(signals.hasSensitiveAlert);

  const baseStudent: Student = {
    ...(existing ?? createStudentProfile(id, account.full_name)),
    id,
    fullName: account.full_name,
    className: existing?.className ?? "9",
    currentStep: "CAM KẾT",
    completedSteps: ["THU", "LỌC", "THỬ", "CHỐT", "CAM KẾT"],
    shareWithParent: entry.username.toLowerCase() === "phamthixuanmai918",
    privacyConsentAccepted: true,
    privacyConsentAcceptedAt: "19:20 25/11/2026",
    profile: {
      abilitiesTeacherNote: "",
      abilitiesStudentSelf: entry.abilities ?? dir.abilitiesPool[index % dir.abilitiesPool.length],
      hollandSelectedIds: quiz.hollandTop,
      hollandSummaryText: quiz.summaryText,
      interestQuiz: quiz,
      conditions: {
        commuteDistance: entry.commute ?? dir.commutePool[index % dir.commutePool.length],
        familyFinance: entry.finance ?? dir.financePool[index % dir.financePool.length],
        healthNote: index % 5 === 0 ? "Hay đau dạ dày khi thức khuya, cần giữ giờ ngủ." : "Ổn định",
        otherConditions: entry.other ?? dir.otherPool[index % dir.otherPool.length],
      },
    },
    criteria,
    consideredOptions: [chosenOption, altOption, thirdOption],
    joinedExperienceIds: experiences,
    journal,
    scenarioReflections: [scenario],
    commitment: {
      studentFullName: account.full_name,
      className: "9",
      chosenOption: chosenTitle,
      reasonInOwnWords: entry.exception
        ? `${dir.letterPool[index % dir.letterPool.length]} ${entry.exception.note}`
        : dir.letterPool[index % dir.letterPool.length],
      preMortemNote: entry.exception
        ? `${dir.preMortemPool[index % dir.preMortemPool.length]} ${entry.exception.note}`
        : dir.preMortemPool[index % dir.preMortemPool.length],
      actionPlan,
      deadlineDate: deadline,
      studentConfirmedAt: confirmedAt,
      parentConfirmedAt:
        entry.username.toLowerCase() === "phamthixuanmai918"
          ? timestamp(2, "21", "20")
          : null,
      teacherConfirmedAt: null,
    },
    signals,
    assessment,
    summary: undefined,
  };

  let aiMessage: AIMessage | undefined;
  let moderationLog: AIModerationLog | undefined;
  if (entry.ai) {
    const createdAt = timestamp(entry.ai.dayOffset === 0 ? 2 : 1, entry.ai.hour, "10");
    aiMessage = {
      id: `ai-seed-${slugged}`,
      studentId: id,
      studentName: account.full_name,
      createdAt,
      triggerReason: entry.ai.trigger,
      studentText: entry.ai.studentText,
      aiReply: entry.ai.reply,
      originalAiReply: entry.ai.reply,
      nhayCam: Boolean(entry.ai.sensitive),
      dauHieu: entry.ai.sensitive
        ? "Chia sẻ áp lực tài chính gia đình và lo lắng về lựa chọn."
        : "",
      loaiCauHoi: entry.ai.type,
      layer1Triggered: false,
      layer2Filtered: false,
      status: "chờ duyệt",
      visibleToStudent: true,
    };
    moderationLog = {
      id: `log-seed-${slugged}`,
      messageId: aiMessage.id,
      studentId: id,
      studentName: account.full_name,
      action: "tạo mới",
      actor: "Trợ lí AI (Gemini)",
      timestamp: createdAt,
      studentText: aiMessage.studentText,
      originalReply: entry.ai.reply,
      reason: `Tạo phản hồi gợi mở (${entry.ai.type})`,
    };
  }

  const summaryMessages = [
    ...existingAIMessages.filter((message) => message.studentId === id),
    ...(aiMessage ? [aiMessage] : []),
  ];
  const summary = buildStudentSummary(baseStudent, summaryMessages, INITIAL_EXPERIENCES);

  const hollandGroups = quiz.hollandRanking
    .slice(0, 3)
    .map((group) => `${group.letter} – ${group.name} (${group.score} điểm)`)
    .join(", ");

  const narrativeParts = [
    `${account.full_name} (Lớp 9) đã hoàn thành đủ 5 bước THU - LỌC - THỬ - CHỐT - ĐỒNG HÀNH và ghi nhận Phiếu đồng hành lúc ${confirmedAt}.`,
    `Bài trắc nghiệm hoàn thành ngày 28/11/2026 cho mã Holland ${quiz.hollandCode} (${hollandGroups}) cùng xu hướng MBTI ${quiz.mbtiType}.`,
    `Điều kiện thực tế: ${baseStudent.profile.conditions.commuteDistance}; tài chính ${baseStudent.profile.conditions.familyFinance}; sức khỏe ${baseStudent.profile.conditions.healthNote.toLowerCase()}; ${baseStudent.profile.conditions.otherConditions.toLowerCase()}.`,
    `Ở bước LỌC, em đặt ${criteria.length} tiêu chí ${criteriaLabels.join(", ")} và giữ lại ${chosenTitle}; hai phương án còn lại được tạm gác sau khi đối chiếu.`,
    `Ở bước THỬ, em trải nghiệm tình huống ${dir.pathwayTitle} và hoàn thành phiếu cảm nhận 3 câu, ghi nhận mức độ thay đổi suy nghĩ sau trải nghiệm.`,
    `Ở bước CHỐT, em chọn ${chosenTitle} với hạn ${displayDate(deadline)}; kế hoạch ngắn hạn gồm ${actionPlan.length} việc, việc đầu tiên hạn ${displayDate(actionPlan[0].dueDate)}.`,
    `Tự đánh giá sau hành trình: Hiểu bản thân ${assessment.after.understandingSelf}; Hiểu các lộ trình ${assessment.after.understandingPathways}; Thu hẹp phương án ${assessment.after.narrowingOptions}; Quyết định đúng hạn ${assessment.after.decidingOnTime}; Đồng hành & hành động ${assessment.after.committingAndActing}.`,
    entry.exception
      ? `Điểm cần lưu ý: ${entry.exception.note}`
      : hasSensitive
      ? `Giáo viên nên trao đổi trực tiếp vì em có chia sẻ căng thẳng hoặc áp lực gia đình trong quá trình chọn hướng.`
      : `Giáo viên và gia đình nên đồng hành bằng cách theo dõi ${actionPlan.length} việc ngắn hạn và nhắc nhẹ nhịp học.`,
  ];

  summary.aiNarrative = narrativeParts.join(" ");
  summary.sentToTeacherAt = summary.generatedAt;
  summary.sentToParentAt = baseStudent.shareWithParent ? summary.generatedAt : null;

  const student: Student = {
    ...baseStudent,
    summary,
    syncRevision:
      (typeof existing?.syncRevision === "number" ? existing.syncRevision : 0) + 1,
  };

  let meeting: Meeting | undefined;
  if (entry.meeting) {
    meeting = {
      id: `meet-seed-${slugged}`,
      studentId: id,
      studentName: account.full_name,
      dateTime: entry.meeting.dateTime,
      locationOrChannel: "Phòng tư vấn trường THCS",
      parentInvited: true,
      status: "Đã lên lịch",
      keyPoints: entry.meeting.keyPoints,
      agreedChoice: "",
      nextSteps: entry.meeting.nextSteps,
      confirmations: { student: true, parent: false, teacher: true },
    };
  }

  return { student, aiMessage, moderationLog, meeting };
}

async function main(): Promise<void> {
  const accounts = await rest<AccountRow[]>(
    `/rest/v1/auth_accounts?select=id,full_name,role,username,username_key,class_name,homeroom_teacher_username&role=eq.student`
  );
  const accountByKey = new Map(
    accounts.map((account) => [account.username_key.toLowerCase(), account])
  );
  const records = await rest<StudentRecordRow[]>(
    "/rest/v1/student_records?select=*"
  );
  const recordByStudentId = new Map(
    records.map((record) => [record.student_id, record])
  );
  const existingMessages = await rest<{ id: string; student_id: string; payload: AIMessage }[]>(
    "/rest/v1/ai_messages?select=id,student_id,payload"
  );
  const existingMessageIds = new Set(existingMessages.map((row) => row.id));
  const existingMeetings = await rest<{ id: string; student_id: string; payload: Meeting }[]>(
    "/rest/v1/meetings?select=id,student_id,payload"
  );
  const existingMeetingIds = new Set(existingMeetings.map((row) => row.id));
  const existingLogs = await rest<{ id: string }[]>(
    "/rest/v1/ai_moderation_logs?select=id"
  );
  const existingLogIds = new Set(existingLogs.map((row) => row.id));

  const todayIso = new Date().toISOString();
  let written = 0;
  let aiCreated = 0;
  let meetingsCreated = 0;
  const directionsCount: Record<string, number> = {};
  const meetingsList: Meeting[] = [];

  for (let index = 0; index < ROSTER.length; index += 1) {
    const entry = ROSTER[index];
    const key = entry.username.toLowerCase();
    if (key === PRESERVED_USERNAME) continue;
    const account = accountByKey.get(key);
    if (!account) {
      throw new Error(`Không tìm thấy tài khoản học sinh ${entry.username}`);
    }
    const studentId = `acc:${account.id}`;
    const existingRecord = recordByStudentId.get(studentId);
    const existingStudent = existingRecord?.student;
    const built = buildOne(
      entry,
      account,
      existingStudent,
      index,
      existingMessages.map((row) => row.payload)
    );

    await rest("/rest/v1/student_records?on_conflict=student_id", {
      method: "POST",
      body: {
        student_id: studentId,
        account_id: existingRecord?.account_id ?? account.id,
        full_name: account.full_name,
        class_name: existingRecord?.class_name ?? account.class_name ?? "9",
        teacher_username:
          existingRecord?.teacher_username ||
          account.homeroom_teacher_username ||
          TEACHER_USERNAME,
        updated_at: todayIso,
        student: built.student,
      },
      prefer: "resolution=merge-duplicates,return=representation",
    });
    written += 1;
    directionsCount[entry.dir] = (directionsCount[entry.dir] ?? 0) + 1;

    if (built.aiMessage && !existingMessageIds.has(built.aiMessage.id)) {
      await rest("/rest/v1/ai_messages?on_conflict=id", {
        method: "POST",
        body: {
          id: built.aiMessage.id,
          student_id: built.aiMessage.studentId,
          payload: built.aiMessage,
          updated_at: todayIso,
        },
        prefer: "resolution=merge-duplicates,return=representation",
      });
      aiCreated += 1;
      existingMessageIds.add(built.aiMessage.id);
    }
    if (built.moderationLog && !existingLogIds.has(built.moderationLog.id)) {
      await rest("/rest/v1/ai_moderation_logs?on_conflict=id", {
        method: "POST",
        body: {
          id: built.moderationLog.id,
          student_id: built.moderationLog.studentId,
          payload: built.moderationLog,
          updated_at: todayIso,
        },
        prefer: "resolution=merge-duplicates,return=representation",
      });
      existingLogIds.add(built.moderationLog.id);
    }
    if (built.meeting && !existingMeetingIds.has(built.meeting.id)) {
      await rest("/rest/v1/meetings?on_conflict=id", {
        method: "POST",
        body: {
          id: built.meeting.id,
          student_id: built.meeting.studentId,
          payload: built.meeting,
          updated_at: todayIso,
        },
        prefer: "resolution=merge-duplicates,return=representation",
      });
      meetingsCreated += 1;
      existingMeetingIds.add(built.meeting.id);
    }
    if (built.meeting) meetingsList.push(built.meeting);
  }

  // Đọc lại để xác minh.
  const finalRecords = await rest<StudentRecordRow[]>(
    "/rest/v1/student_records?select=*"
  );
  const finalMessages = await rest<{ id: string; student_id: string; payload: AIMessage }[]>(
    "/rest/v1/ai_messages?select=id,student_id,payload"
  );
  const finalMeetings = await rest<{ id: string; student_id: string; payload: Meeting }[]>(
    "/rest/v1/meetings?select=id,student_id,payload"
  );
  const thịnh = finalRecords.find((row) => row.student.fullName === "Trần Phước Thịnh");
  const completed = finalRecords.filter(
    (row) =>
      ["THU", "LỌC", "THỬ", "CHỐT"].every((step) =>
        (row.student.completedSteps ?? []).includes(step as never)
      ) && Boolean(row.student.commitment.studentConfirmedAt)
  );
  const summaryCount = finalRecords.filter((row) => Boolean(row.student.summary)).length;
  const attentionCount = finalRecords.filter((row) => {
    const signals = row.student.signals;
    return (
      signals.hasSensitiveAlert ||
      signals.changeOptionCount > 0 ||
      signals.addedAfterCommit ||
      signals.abandonedCommitStep ||
      signals.hesitancyPhrasesCount > 0
    );
  }).length;
  const pendingAI = finalMessages.filter((row) => row.payload.status === "chờ duyệt");
  const pendingStudents = new Set(pendingAI.map((row) => row.student_id));

  const directionLabels: Record<DirectionKey, string> = {
    "thpt-cong": "THPT công lập",
    "thpt-tu": "THPT tư thục",
    gdtx: "Giáo dục thường xuyên",
    "trung-cap": "Trung cấp nghề",
    "so-cap": "Sơ cấp nghề & đi làm",
  };
  console.log("=== BÁO CÁO SEED LỚP 47 HỌC SINH ===");
  console.log(`Học sinh đã ghi/ cập nhật lần này: ${written}`);
  console.log(`Tổng hồ sơ trong lớp: ${finalRecords.length}`);
  console.log(`Hồ sơ hoàn thành 5 bước + Phiếu đồng hành: ${completed.length}/${finalRecords.length}`);
  console.log(`Hồ sơ có bản tổng hợp giáo viên: ${summaryCount}/${finalRecords.length}`);
  for (const key of Object.keys(directionLabels) as DirectionKey[]) {
    const count = finalRecords.filter(
      (row) => row.student.consideredOptions.find((o) => o.status === "Đã chọn")?.pathwayId === DIRECTIONS[key].pathwayId
    ).length;
    console.log(`- ${directionLabels[key]}: ${count}`);
  }
  console.log(`Số ca ngoại lệ có chủ đích: ${ROSTER.filter((entry) => entry.exception).length}`);
  console.log(`Hồ sơ "Cần lưu ý" (tín hiệu hành vi): ${attentionCount}`);
  console.log(`Mục "Duyệt AI" đang chờ: ${pendingAI.length} (${pendingStudents.size} học sinh)`);
  console.log(`Lịch họp ba bên trong hệ thống: ${finalMeetings.length}`);
  for (const row of finalMeetings.sort((a, b) => a.payload.dateTime.localeCompare(b.payload.dateTime))) {
    console.log(
      `  • ${row.payload.dateTime} – ${row.payload.studentName} – ${row.payload.status} – ${row.payload.keyPoints.slice(0, 90)}…`
    );
  }
  console.log(`Trần Phước Thịnh được giữ nguyên: ${thịnh ? "Có" : "Không"} (deadline ${thịnh?.student.commitment.deadlineDate ?? "-"}, lựa chọn ${thịnh?.student.commitment.chosenOption ?? "-"})`);
  console.log(`AI message mới tạo lần này: ${aiCreated}; lịch họp mới: ${meetingsCreated}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
