import type {
  HollandGroupId,
  HollandGroupScore,
  InterestQuizAnalysis,
  InterestQuizAnswer,
  InterestQuizQuestion,
  InterestQuizResult,
  InterestQuizScores,
  MbtiLetter,
  MbtiPairScore,
} from "../types";
import { HOLLAND_GROUPS } from "./hollandGroups";

export const INTEREST_QUIZ_QUESTIONS: InterestQuizQuestion[] = [
  {
    id: "iq-1",
    prompt:
      "Khi được chọn một hoạt động ngoại khóa vào cuối tuần, em hào hứng hơn với việc nào?",
    options: [
      {
        key: "A",
        text: "Tự tay lắp ráp, sửa chữa đồ vật hoặc thực hành làm sản phẩm thủ công",
        tag: "R",
      },
      {
        key: "B",
        text: "Thảo luận, tìm hiểu nguyên nhân của một hiện tượng khoa học hay giải câu đố logic",
        tag: "I",
      },
    ],
  },
  {
    id: "iq-2",
    prompt:
      "Sau một ngày học tập ở trường có nhiều tiết học và trao đổi nhóm, em thường nạp lại năng lượng bằng cách nào?",
    options: [
      {
        key: "A",
        text: "Trò chuyện, đi chơi hoặc chia sẻ với bạn bè để thấy thoải mái hơn",
        tag: "E",
      },
      {
        key: "B",
        text: "Dành thời gian yên tĩnh ở một mình, nghe nhạc hoặc làm việc riêng",
        tag: "I_mbti",
      },
    ],
  },
  {
    id: "iq-3",
    prompt:
      "Nếu lớp tổ chức một dự án truyền thông hoặc ngày hội, em muốn đảm nhận vai trò nào nhất?",
    options: [
      {
        key: "A",
        text: "Thiết kế poster, trang trí không gian, viết kịch bản hoặc biểu diễn tiết mục",
        tag: "A",
      },
      {
        key: "B",
        text: "Đứng ra hướng dẫn, kết nối các bạn và hỗ trợ mọi người phối hợp nhịp nhàng",
        tag: "S_holland",
      },
    ],
  },
  {
    id: "iq-4",
    prompt:
      "Khi tiếp cận một bài học mới hoặc một hướng đi sau lớp 9, em thường chú ý điều gì trước?",
    options: [
      {
        key: "A",
        text: "Các thông tin cụ thể, rõ ràng như môn học, lịch học, điểm chuẩn và việc làm thực tế",
        tag: "S_mbti",
      },
      {
        key: "B",
        text: "Ý nghĩa lâu dài, cơ hội phát triển mới mẻ và những khả năng có thể mở ra trong tương lai",
        tag: "N",
      },
    ],
  },
  {
    id: "iq-5",
    prompt:
      "Trong một nhóm học tập chuẩn bị thuyết trình, em thường tự nhiên làm việc gì?",
    options: [
      {
        key: "A",
        text: "Đề xuất kế hoạch, phân công nhiệm vụ và thúc đẩy cả nhóm hoàn thành đúng mục tiêu",
        tag: "E_holland",
      },
      {
        key: "B",
        text: "Tổng hợp tài liệu, kiểm tra lỗi chính tả, sắp xếp slide và số liệu thật ngăn nắp",
        tag: "C",
      },
    ],
  },
  {
    id: "iq-6",
    prompt:
      "Khi đứng trước hai lựa chọn khó phân xử (ví dụ chọn trường hay chọn tổ hợp môn), em dựa vào điều gì nhiều hơn?",
    options: [
      {
        key: "A",
        text: "Phân tích ưu – nhược điểm một cách khách quan, hợp lý và có căn cứ rõ ràng",
        tag: "T",
      },
      {
        key: "B",
        text: "Cân nhắc cảm xúc của bản thân, sự thoải mái và sự hòa hợp với gia đình, bạn bè",
        tag: "F",
      },
    ],
  },
  {
    id: "iq-7",
    prompt:
      "Trong các tiết thực hành hoặc trải nghiệm thực tế, kiểu hoạt động nào khiến em thấy cuốn hút?",
    options: [
      {
        key: "A",
        text: "Vận hành máy móc, dụng cụ kỹ thuật hoặc làm việc ngoài trời",
        tag: "R",
      },
      {
        key: "B",
        text: "Vẽ phác thảo, phối màu, sáng tạo ý tưởng mới không bị gò bó theo khuôn mẫu",
        tag: "A",
      },
    ],
  },
  {
    id: "iq-8",
    prompt:
      "Khi chuẩn bị cho kỳ thi hoặc hoàn thành một bài tập lớn, phong cách làm việc của em là gì?",
    options: [
      {
        key: "A",
        text: "Lập thời gian biểu từ sớm, chia nhỏ từng bước và làm xong trước hạn mới yên tâm",
        tag: "J",
      },
      {
        key: "B",
        text: "Thích làm việc linh hoạt theo cảm hứng, đến sát hạn thường tập trung bứt tốc rất nhanh",
        tag: "P",
      },
    ],
  },
  {
    id: "iq-9",
    prompt:
      "Khi gặp một vấn đề hóc búa trong học tập hoặc đời sống, phản ứng đầu tiên của em là gì?",
    options: [
      {
        key: "A",
        text: "Đào sâu suy nghĩ, tra cứu tài liệu và tự tìm ra quy luật hoạt động của nó",
        tag: "I",
      },
      {
        key: "B",
        text: "Lắng nghe, hỏi han và tìm cách giúp đỡ những người xung quanh cùng vượt qua",
        tag: "S_holland",
      },
    ],
  },
  {
    id: "iq-10",
    prompt:
      "Trong một buổi thảo luận lớp đông người, em thường có xu hướng như thế nào?",
    options: [
      {
        key: "A",
        text: "Sẵn sàng phát biểu ý kiến ngay khi nảy ra suy nghĩ và thích không khí sôi nổi",
        tag: "E",
      },
      {
        key: "B",
        text: "Quan sát, suy nghĩ kỹ trong đầu trước rồi mới chia sẻ khi thật sự cần thiết",
        tag: "I_mbti",
      },
    ],
  },
  {
    id: "iq-11",
    prompt:
      "Nếu được giao phụ trách một gian hàng hội chợ của lớp, em thích phần việc nào hơn?",
    options: [
      {
        key: "A",
        text: "Trực tiếp mời chào, thuyết phục khách và điều phối các bạn bán hàng",
        tag: "E_holland",
      },
      {
        key: "B",
        text: "Ghi chép thu chi, kiểm đếm hàng hóa cẩn thận từng món để không sai sót",
        tag: "C",
      },
    ],
  },
  {
    id: "iq-12",
    prompt:
      "Khi đọc hướng dẫn của một hoạt động trải nghiệm mới, em thích kiểu hướng dẫn nào?",
    options: [
      {
        key: "A",
        text: "Chỉ rõ từng bước thực hiện cụ thể, làm theo đúng trình tự là ra kết quả",
        tag: "S_mbti",
      },
      {
        key: "B",
        text: "Nêu mục tiêu chung để em tự hình dung cách làm mới và sáng tạo theo ý mình",
        tag: "N",
      },
    ],
  },
  {
    id: "iq-13",
    prompt:
      "Kiểu môi trường học tập hoặc làm việc nào khiến em cảm thấy dễ phát huy khả năng nhất?",
    options: [
      {
        key: "A",
        text: "Phòng thí nghiệm, thư viện hoặc nơi yên tĩnh để nghiên cứu, phân tích sâu",
        tag: "I",
      },
      {
        key: "B",
        text: "Xưởng thực hành, phòng kỹ thuật hoặc công việc gắn với thao tác thực tế rõ ràng",
        tag: "R",
      },
    ],
  },
  {
    id: "iq-14",
    prompt:
      "Khi một người bạn thân đang băn khoăn chưa biết chọn hướng đi nào sau THCS, em thường làm gì?",
    options: [
      {
        key: "A",
        text: "Giúp bạn liệt kê các tiêu chí thực tế để so sánh xem phương án nào hợp lý nhất",
        tag: "T",
      },
      {
        key: "B",
        text: "Lắng nghe, động viên để bạn bớt lo lắng và cảm thấy được thấu hiểu trước tiên",
        tag: "F",
      },
    ],
  },
  {
    id: "iq-15",
    prompt:
      "Khi tham gia câu lạc bộ của trường, em thấy mình hợp với hoạt động nào hơn?",
    options: [
      {
        key: "A",
        text: "Sáng tác nội dung, thiết kế ấn phẩm, nhiếp ảnh hoặc biểu diễn nghệ thuật",
        tag: "A",
      },
      {
        key: "B",
        text: "Tổ chức sự kiện, kêu gọi tài trợ hoặc làm trưởng nhóm điều hành hoạt động",
        tag: "E_holland",
      },
    ],
  },
  {
    id: "iq-16",
    prompt:
      "Khi lên kế hoạch cho một tuần học tập và ôn luyện, em cảm thấy thoải mái hơn khi nào?",
    options: [
      {
        key: "A",
        text: "Mọi khung giờ được sắp xếp rõ ràng, cố định để dễ theo dõi và thực hiện",
        tag: "J",
      },
      {
        key: "B",
        text: "Để lịch trình mở và linh hoạt thay đổi tùy theo tình huống phát sinh trong ngày",
        tag: "P",
      },
    ],
  },
  {
    id: "iq-17",
    prompt:
      "Giữa hai công việc hỗ trợ lớp học sau đây, em sẵn sàng nhận việc nào hơn?",
    options: [
      {
        key: "A",
        text: "Kèm cặp, giải thích bài cho các bạn học chậm hơn hoặc tư vấn, lắng nghe bạn bè",
        tag: "S_holland",
      },
      {
        key: "B",
        text: "Nhập dữ liệu, lập bảng theo dõi điểm danh, sắp xếp hồ sơ lớp theo trật tự",
        tag: "C",
      },
    ],
  },
  {
    id: "iq-18",
    prompt:
      "Khi tìm hiểu về một ngành nghề hoặc một ngôi trường cấp 3, điều gì thu hút em hơn?",
    options: [
      {
        key: "A",
        text: "Cơ sở vật chất, lộ trình học tập cụ thể và các môn học chính xác của trường đó",
        tag: "S_mbti",
      },
      {
        key: "B",
        text: "Bầu không khí năng động, những trải nghiệm mới mẻ và định hướng tương lai rộng mở",
        tag: "N",
      },
    ],
  },
  {
    id: "iq-19",
    prompt: "Khi giải quyết một nhiệm vụ thực tế, em tin tưởng vào điều gì hơn?",
    options: [
      {
        key: "A",
        text: "Sự chính xác, tuân thủ quy trình và kiểm tra kỹ từng chi tiết nhỏ",
        tag: "C",
      },
      {
        key: "B",
        text: "Khả năng tự tay thử nghiệm, thao tác trực tiếp và sửa lỗi ngay trên vật thật",
        tag: "R",
      },
    ],
  },
  {
    id: "iq-20",
    prompt:
      "Khi kế hoạch học tập hoặc dự định ban đầu của em bất ngờ thay đổi, em phản ứng thế nào?",
    options: [
      {
        key: "A",
        text: "Thấy hơi bối rối vì lệch kế hoạch, muốn nhanh chóng sắp xếp lại lịch trình mới",
        tag: "J",
      },
      {
        key: "B",
        text: "Thích nghi khá nhanh, xem đó là cơ hội để thử một cách tiếp cận khác thú vị hơn",
        tag: "P",
      },
    ],
  },
];

const HOLLAND_TAG_TO_GROUP: Partial<Record<InterestQuizAnswer["tag"], HollandGroupId>> = {
  R: "ki_thuat",
  I: "nghien_cuu",
  A: "nghe_thuat",
  S_holland: "xa_hoi",
  E_holland: "quan_li",
  C: "nghiep_vu",
};

const MBTI_TAG_TO_LETTER: Partial<Record<InterestQuizAnswer["tag"], MbtiLetter>> = {
  E: "E",
  I_mbti: "I",
  S_mbti: "S",
  N: "N",
  T: "T",
  F: "F",
  J: "J",
  P: "P",
};

const HOLLAND_GROUP_ORDER: HollandGroupId[] = [
  "ki_thuat",
  "nghien_cuu",
  "nghe_thuat",
  "xa_hoi",
  "quan_li",
  "nghiep_vu",
];

/** Thứ tự chuẩn RIASEC cũng chính là thứ tự ưu tiên khi các nhóm bằng điểm. */
export const HOLLAND_CODE_LETTER: Record<HollandGroupId, string> = {
  ki_thuat: "R",
  nghien_cuu: "I",
  nghe_thuat: "A",
  xa_hoi: "S",
  quan_li: "E",
  nghiep_vu: "C",
};

export const MBTI_PAIR_DEFS: {
  pair: "EI" | "SN" | "TF" | "JP";
  label: string;
  left: MbtiLetter;
  right: MbtiLetter;
}[] = [
  { pair: "EI", label: "Hướng năng lượng", left: "E", right: "I" },
  { pair: "SN", label: "Cách tiếp nhận thông tin", left: "S", right: "N" },
  { pair: "TF", label: "Cách ra quyết định", left: "T", right: "F" },
  { pair: "JP", label: "Cách sắp xếp công việc", left: "J", right: "P" },
];

export interface InterestQuizEvaluation {
  scores: InterestQuizScores;
  hollandRanking: HollandGroupScore[];
  hollandTop: HollandGroupId[];
  hollandCode: string;
  hollandTieNote: string;
  mbtiType: string;
  mbtiDetail: InterestQuizResult["mbtiDetail"];
  mbtiPairs: MbtiPairScore[];
  mbtiTieNote: string;
  summaryText: string;
}

/** Xếp hạng đủ 6 nhóm Holland; bằng điểm thì xếp theo thứ tự RIASEC (R–I–A–S–E–C). */
export function rankHollandGroups(
  holland: Record<HollandGroupId, number>
): HollandGroupScore[] {
  return [...HOLLAND_GROUP_ORDER]
    .sort(
      (a, b) =>
        holland[b] - holland[a] ||
        HOLLAND_GROUP_ORDER.indexOf(a) - HOLLAND_GROUP_ORDER.indexOf(b)
    )
    .map((id) => ({
      id,
      letter: HOLLAND_CODE_LETTER[id],
      name: HOLLAND_GROUPS[id].name,
      score: holland[id],
    }));
}

export function buildHollandTieNote(ranking: HollandGroupScore[]): string {
  const notes: string[] = [];

  const tied = ranking.filter((item, index) => {
    if (item.score <= 0) return false;
    const before = ranking[index - 1];
    const after = ranking[index + 1];
    return (
      (before && before.score === item.score) ||
      (after && after.score === item.score)
    );
  });
  if (tied.length > 0) {
    notes.push(
      `Các nhóm bằng điểm: ${tied
        .map((item) => `${item.name} ${item.score} điểm`)
        .join(", ")}. Khi bằng điểm, hệ thống xếp theo thứ tự chuẩn RIASEC (R–I–A–S–E–C) để mã 3 chữ cái luôn ổn định.`
    );
  }

  const third = ranking[2];
  const fourth = ranking[3];
  if (third && fourth && third.score > 0 && third.score === fourth.score) {
    notes.push(
      `Nhóm ${fourth.name} cũng đạt ${fourth.score} điểm, cùng mức với nhóm thứ ba, nhưng đứng sau theo thứ tự RIASEC nên không vào mã 3 chữ cái.`
    );
  }

  if (ranking.slice(0, 3).some((item) => item.score === 0)) {
    notes.push(
      "Một số nhóm chưa có lựa chọn nào (0 điểm); mã 3 chữ cái được bổ sung theo thứ tự RIASEC và chỉ nên xem là gợi ý ban đầu."
    );
  }

  return notes.join(" ");
}

export function buildMbtiPairs(
  mbti: Record<MbtiLetter, number>,
  detail: InterestQuizResult["mbtiDetail"]
): MbtiPairScore[] {
  return MBTI_PAIR_DEFS.map(({ pair, label, left, right }) => {
    const leftScore = mbti[left] ?? 0;
    const rightScore = mbti[right] ?? 0;
    const total = leftScore + rightScore;
    const leftPercent = total > 0 ? Math.round((leftScore / total) * 100) : 0;
    return {
      pair,
      label,
      left,
      right,
      leftScore,
      rightScore,
      leftPercent,
      rightPercent: total > 0 ? 100 - leftPercent : 0,
      dominant: detail[pair],
      balanced: leftScore === rightScore,
    };
  });
}

export function buildMbtiTieNote(pairs: MbtiPairScore[]): string {
  const balanced = pairs.filter((item) => item.balanced);
  if (balanced.length === 0) return "";
  return balanced
    .map(
      (item) =>
        `Cặp ${item.label.toLowerCase()} (${item.left}–${item.right}) đang cân bằng ${item.leftScore}–${item.rightScore} điểm; hệ thống chọn ${item.dominant} để mã MBTI ổn định, nên xem đây là điểm em cần quan sát thêm.`
    )
    .join(" ");
}

export function evaluateInterestQuiz(
  answers: InterestQuizAnswer[]
): InterestQuizEvaluation {
  const holland = HOLLAND_GROUP_ORDER.reduce(
    (acc, id) => ({ ...acc, [id]: 0 }),
    {} as Record<HollandGroupId, number>
  );
  const mbti = ["E", "I", "S", "N", "T", "F", "J", "P"].reduce(
    (acc, letter) => ({ ...acc, [letter]: 0 }),
    {} as Record<MbtiLetter, number>
  );

  for (const answer of answers) {
    const hollandGroup = HOLLAND_TAG_TO_GROUP[answer.tag];
    if (hollandGroup) holland[hollandGroup] += 1;

    const mbtiLetter = MBTI_TAG_TO_LETTER[answer.tag];
    if (mbtiLetter) mbti[mbtiLetter] += 1;
  }

  const hollandRanking = rankHollandGroups(holland);
  const hollandTop = hollandRanking
    .slice(0, 3)
    .map((item) => item.id);
  const hollandCode = hollandRanking
    .slice(0, 3)
    .map((item) => item.letter)
    .join("");
  const hollandTieNote = buildHollandTieNote(hollandRanking);

  const socialSignal = holland.xa_hoi + holland.quan_li;
  const solitarySignal = holland.nghien_cuu + holland.ki_thuat;
  const thinkingSignal =
    holland.nghien_cuu + holland.ki_thuat + holland.nghiep_vu;
  const feelingSignal =
    holland.xa_hoi + holland.nghe_thuat + holland.quan_li;

  const ei = mbti.E === mbti.I ? (socialSignal >= solitarySignal ? "E" : "I") : mbti.E > mbti.I ? "E" : "I";
  const sn = mbti.S > mbti.N ? "S" : "N";
  const tf = mbti.T === mbti.F ? (thinkingSignal >= feelingSignal ? "T" : "F") : mbti.T > mbti.F ? "T" : "F";
  const jp = mbti.J > mbti.P ? "J" : "P";

  const mbtiDetail = { EI: ei, SN: sn, TF: tf, JP: jp } as InterestQuizResult["mbtiDetail"];
  const mbtiType = `${ei}${sn}${tf}${jp}`;
  const mbtiPairs = buildMbtiPairs(mbti, mbtiDetail);
  const mbtiTieNote = buildMbtiTieNote(mbtiPairs);
  const mbtiPercentSummary = mbtiPairs
    .map(
      (item) =>
        `${item.dominant} ${
          item.dominant === item.left ? item.leftPercent : item.rightPercent
        }%`
    )
    .join(" · ");
  const hollandSummary = hollandRanking
    .slice(0, 3)
    .map((item) => `${item.name} (${item.score} điểm)`)
    .join(", ");

  return {
    scores: { holland, mbti },
    hollandRanking,
    hollandTop,
    hollandCode,
    hollandTieNote,
    mbtiType,
    mbtiDetail,
    mbtiPairs,
    mbtiTieNote,
    summaryText: `Mã Holland ${hollandCode}: ${hollandSummary}. Xu hướng MBTI gợi ý ${mbtiType} (${mbtiPercentSummary}).${
      hollandTieNote ? ` ${hollandTieNote}` : ""
    }`,
  };
}

const MBTI_DIMENSION_TEXT: Record<MbtiLetter, string> = {
  E: "Em có xu hướng nạp năng lượng qua trao đổi và hoạt động cùng mọi người",
  I: "Em thường quan sát, suy nghĩ kỹ trong đầu trước khi chia sẻ",
  S: "Em chú ý đến thông tin cụ thể, rõ ràng và những bước làm thực tế",
  N: "Em quan tâm đến ý nghĩa tổng thể, khả năng mới và những điều có thể mở ra",
  T: "Khi quyết định, em nghiêng về phân tích lợi hại và căn cứ khách quan",
  F: "Khi quyết định, em cân nhắc cảm xúc, sự hòa hợp và ảnh hưởng tới mọi người",
  J: "Em thoải mái hơn khi có kế hoạch rõ ràng và biết trước các bước tiếp theo",
  P: "Em thoải mái hơn khi được linh hoạt và điều chỉnh theo tình huống",
};

const HOLLAND_ENVIRONMENT_TEXT: Record<HollandGroupId, string> = {
  ki_thuat:
    "môi trường có nhiều hoạt động thực hành, xưởng kỹ thuật, câu lạc bộ robotics hoặc các tổ hợp môn có Toán, Vật lí, Công nghệ",
  nghien_cuu:
    "môi trường có thư viện, phòng thí nghiệm, các dự án nghiên cứu nhỏ và tổ hợp môn có Toán, Vật lí, Hóa học hoặc Sinh học",
  nghe_thuat:
    "môi trường ưu tiên sáng tạo như câu lạc bộ truyền thông, thiết kế, nhiếp ảnh, biểu diễn và các môn học thiên về ngôn ngữ, nghệ thuật",
  xa_hoi:
    "môi trường làm việc cùng người khác như câu lạc bộ tình nguyện, hỗ trợ học tập, hoạt động cộng đồng và các môn học gắn với giao tiếp",
  quan_li:
    "môi trường có hoạt động tổ chức sự kiện, ban cán sự lớp, câu lạc bộ khởi nghiệp hoặc dự án nhóm cần người điều phối",
  nghiep_vu:
    "môi trường đề cao sự ngăn nắp, quy trình rõ ràng như công tác thư viện, hậu cần, quản lý dữ liệu và các hoạt động cần ghi chép chính xác",
};

const HOLLAND_CAREER_TEXT: Record<HollandGroupId, string> = {
  ki_thuat:
    "các nhóm ngành kỹ thuật – công nghệ như cơ khí, điện – điện tử, tự động hóa, xây dựng, nông nghiệp kỹ thuật, với môi trường xưởng thực hành, nhà máy hoặc công trường",
  nghien_cuu:
    "các nhóm ngành khoa học tự nhiên, công nghệ thông tin, y – dược, nghiên cứu môi trường, với môi trường phòng thí nghiệm, trung tâm nghiên cứu hoặc lớp học chuyên sâu",
  nghe_thuat:
    "các nhóm ngành truyền thông, thiết kế đồ họa, kiến trúc, mỹ thuật, âm nhạc, ngôn ngữ, với môi trường studio, tòa soạn hoặc không gian sáng tạo",
  xa_hoi:
    "các nhóm ngành giáo dục, y tế – chăm sóc sức khỏe, công tác xã hội, du lịch – dịch vụ, nhân sự, với môi trường làm việc trực tiếp cùng con người",
  quan_li:
    "các nhóm ngành quản trị kinh doanh, kinh doanh – bán hàng, logistics, du lịch, tổ chức sự kiện, với môi trường năng động, cần thuyết phục và điều phối",
  nghiep_vu:
    "các nhóm ngành kế toán, hành chính – văn phòng, tài chính – ngân hàng, thư viện, hậu cần, với môi trường quy trình rõ ràng và dữ liệu có tổ chức",
};

const MBTI_WORK_STYLE: Record<MbtiLetter, string> = {
  E: "có nhiều tương tác và trao đổi trực tiếp với mọi người",
  I: "cho em không gian tập trung sâu và thời gian suy nghĩ độc lập",
  S: "công việc cụ thể, quy trình rõ và kết quả nhìn thấy được",
  N: "công việc mở, có chỗ cho ý tưởng mới và tầm nhìn dài hạn",
  T: "quyết định dựa trên dữ liệu, tiêu chí và lập luận rõ ràng",
  F: "coi trọng con người, sự hòa hợp và tác động tích cực tới người khác",
  J: "kế hoạch rõ ràng, tiến độ cụ thể và biết trước bước tiếp theo",
  P: "linh hoạt, được điều chỉnh cách làm cho phù hợp tình huống",
};

function shorten(text: string, max = 150): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).trimEnd()}…`;
}

function collectChosenActivityTexts(
  answers: InterestQuizAnswer[],
  groupIds: HollandGroupId[]
): string[] {
  const wanted = new Set(groupIds);
  const texts: string[] = [];
  for (const answer of answers) {
    const group = HOLLAND_TAG_TO_GROUP[answer.tag];
    if (!group || !wanted.has(group)) continue;
    const question = INTEREST_QUIZ_QUESTIONS.find(
      (item) => item.id === answer.questionId
    );
    const option = question?.options.find(
      (candidate) => candidate.key === answer.choice
    );
    if (option) texts.push(shorten(option.text));
    if (texts.length === 3) break;
  }
  return texts;
}

export function buildFallbackInterestAnalysis(
  evaluation: InterestQuizEvaluation,
  answers: InterestQuizAnswer[] = []
): InterestQuizAnalysis {
  const {
    mbtiDetail,
    mbtiType,
    hollandTop,
    hollandRanking,
    hollandCode,
    hollandTieNote,
    mbtiPairs,
    mbtiTieNote,
  } = evaluation;
  const topGroups = hollandRanking.slice(0, 3);
  const topNames = topGroups.map((group) => group.name);
  const topDescriptions = topGroups
    .filter((group) => group.score > 0)
    .map((group) => HOLLAND_GROUPS[group.id].descriptionText)
    .join(" ");
  const environments = hollandTop
    .slice(0, 2)
    .map((id) => HOLLAND_ENVIRONMENT_TEXT[id])
    .join("; ");
  const careers = hollandTop
    .slice(0, 2)
    .map((id) => HOLLAND_CAREER_TEXT[id])
    .join("; ");
  const workStyle = `${MBTI_WORK_STYLE[mbtiDetail.EI]}, ${MBTI_WORK_STYLE[mbtiDetail.SN]}, ${MBTI_WORK_STYLE[mbtiDetail.TF]}, ${MBTI_WORK_STYLE[mbtiDetail.JP]}`;
  const chosenActivities = collectChosenActivityTexts(
    answers,
    hollandTop.slice(0, 2)
  );
  const chosenText =
    chosenActivities.length > 0
      ? `Những lựa chọn nổi bật của em như “${chosenActivities.join(
          "”; “"
        )}” cho thấy em hào hứng với các hoạt động này hơn mặt bằng chung.`
      : "";
  const topScore = topGroups[0]?.score ?? 0;
  const thirdScore = topGroups[2]?.score ?? 0;
  const closeScores = topScore - thirdScore <= 1;
  const codeBreakdown = topGroups
    .map(
      (group, index) =>
        `${index + 1}. ${group.letter} – ${group.name} (${group.score} điểm)`
    )
    .join(", ");
  const mbtiBreakdown = mbtiPairs
    .map(
      (item) =>
        `${item.pair}: ${item.dominant} (${item.leftScore}–${item.rightScore})`
    )
    .join("; ");

  return {
    personality: `Trong 4 cặp thiên hướng, em nghiêng về ${mbtiType}. ${MBTI_DIMENSION_TEXT[mbtiDetail.EI]}; ${MBTI_DIMENSION_TEXT[mbtiDetail.SN].toLowerCase()}; ${MBTI_DIMENSION_TEXT[mbtiDetail.TF].toLowerCase()}; ${MBTI_DIMENSION_TEXT[mbtiDetail.JP].toLowerCase()}. Mã MBTI được ghép từ chữ trội của từng cặp (${mbtiBreakdown}).${
      mbtiTieNote ? ` ${mbtiTieNote}` : ""
    } Tổ hợp ${mbtiType} chỉ là một cách quan sát thói quen học tập và ra quyết định, không phải nhãn cố định về em.`,
    interests: `Mã Holland 3 chữ cái của em là ${hollandCode}, ghép từ ba nhóm điểm cao nhất: ${codeBreakdown}. ${
      topDescriptions || `Các nhóm nổi trội của em là ${topNames.join(", ")}.`
    }${chosenText}${hollandTieNote ? ` ${hollandTieNote}` : ""} Em có thể xem đây là những hướng nên thử thêm để kiểm chứng, không phải kết luận cuối cùng.`,
    careerFit: `Với mã ${hollandCode} kết hợp kiểu ${mbtiType}, em có thể bắt đầu tìm hiểu ${careers}. Môi trường làm việc phù hợp thường là nơi ${workStyle}. Ở lớp 9, em chưa cần chọn nghề ngay: có thể kiểm chứng qua lộ trình THPT, GDTX hoặc học nghề, rồi so sánh cảm nhận của mình sau mỗi trải nghiệm thay vì dựa vào một nhãn duy nhất.`,
    advice: `Điểm mạnh dễ nhận thấy của em là sự hứng thú với ${topNames
      .slice(0, 2)
      .join(" và ")}. ${
      closeScores
        ? `Ba nhóm ${topNames.join(", ")} chỉ chênh nhau tối đa 1 điểm nên em đang ở vùng khám phá, chưa cần chốt vội một hướng.`
        : `Nhóm ${topNames[0]} đang nổi trội rõ hơn, nhưng đây vẫn là gợi ý để em thử chứ không phải quyết định thay em.`
    } Lưu ý nhỏ: kết quả trắc nghiệm chỉ phản ánh sở thích tại thời điểm này; em có thể thử ít nhất hai hoạt động thuộc các nhóm trên trong 2–4 tuần và ghi lại điều mình thấy hứng thú hoặc chán để tự điều chỉnh.`,
    environment: `Em có thể thử tìm hiểu ${environments}. Cụ thể, hãy chọn một câu lạc bộ hoặc hoạt động thực hành gắn với nhóm ${topNames[0]}, một môn học/tổ hợp môn liên quan, và hỏi thầy cô về cách tham gia. Khi bước sang lộ trình 5 bước, dùng những gợi ý này để đặt câu hỏi ở bước THU, chọn tiêu chí ở bước LỌC, đăng kí hoạt động trải nghiệm ở bước THỬ, rồi đối chiếu với lựa chọn ở bước CHỐT và ĐỒNG HÀNH.`,
    source: "fallback",
    generatedAt: new Date().toLocaleString("vi-VN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}

export function buildInterestQuizResult(
  answers: InterestQuizAnswer[],
  analysis: InterestQuizAnalysis
): InterestQuizResult {
  const evaluation = evaluateInterestQuiz(answers);
  return {
    version: 1,
    completedAt: new Date().toLocaleString("vi-VN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
    answers,
    scores: evaluation.scores,
    hollandRanking: evaluation.hollandRanking,
    hollandTop: evaluation.hollandTop,
    hollandCode: evaluation.hollandCode,
    hollandTieNote: evaluation.hollandTieNote,
    mbtiType: evaluation.mbtiType,
    mbtiDetail: evaluation.mbtiDetail,
    mbtiPairs: evaluation.mbtiPairs,
    mbtiTieNote: evaluation.mbtiTieNote,
    summaryText: evaluation.summaryText,
    analysis,
  };
}

export function hollandGroupNames(ids: HollandGroupId[]): string {
  return ids.map((id) => HOLLAND_GROUPS[id].name).join(", ");
}

const MBTI_DIMENSIONS: Record<
  keyof InterestQuizResult["mbtiDetail"],
  MbtiLetter[]
> = {
  EI: ["E", "I"],
  SN: ["S", "N"],
  TF: ["T", "F"],
  JP: ["J", "P"],
};

/**
 * Dữ liệu lưu trong localStorage có thể đến từ phiên bản cũ hoặc bị ghi dở.
 * Chỉ chấp nhận kết quả đầy đủ để tránh lỗi render làm trắng toàn bộ ứng dụng.
 * Các trường xếp hạng/mã Holland/MBTI mới được tính lại từ điểm số để bản ghi
 * cũ (chưa có mã 3 chữ cái) vẫn hiển thị minh bạch.
 */
export function sanitizeInterestQuiz(
  raw: unknown
): InterestQuizResult | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const record = raw as Record<string, unknown>;
  if (record.version !== 1) return undefined;
  if (
    typeof record.completedAt !== "string" ||
    typeof record.mbtiType !== "string" ||
    typeof record.summaryText !== "string" ||
    !Array.isArray(record.answers) ||
    !Array.isArray(record.hollandTop)
  ) {
    return undefined;
  }

  const scores = record.scores as Record<string, unknown> | undefined;
  const rawHollandScores = scores?.holland as
    | Record<string, unknown>
    | undefined;
  const rawMbtiScores = scores?.mbti as Record<string, unknown> | undefined;
  if (!rawHollandScores || !rawMbtiScores) return undefined;

  const detail = record.mbtiDetail as Record<string, unknown> | undefined;
  if (!detail) return undefined;
  const mbtiDetail = {} as InterestQuizResult["mbtiDetail"];
  for (const key of Object.keys(MBTI_DIMENSIONS) as (keyof InterestQuizResult["mbtiDetail"])[]) {
    const value = detail[key];
    if (typeof value !== "string" || !MBTI_DIMENSIONS[key].includes(value as MbtiLetter)) {
      return undefined;
    }
    mbtiDetail[key] = value as MbtiLetter;
  }

  const analysis = record.analysis as Record<string, unknown> | undefined;
  if (
    !analysis ||
    typeof analysis.personality !== "string" ||
    typeof analysis.interests !== "string" ||
    typeof analysis.environment !== "string"
  ) {
    return undefined;
  }

  const holland = HOLLAND_GROUP_ORDER.reduce(
    (acc, id) => ({
      ...acc,
      [id]: typeof rawHollandScores[id] === "number" ? (rawHollandScores[id] as number) : 0,
    }),
    {} as InterestQuizScores["holland"]
  );
  const mbti = (["E", "I", "S", "N", "T", "F", "J", "P"] as MbtiLetter[]).reduce(
    (acc, letter) => ({
      ...acc,
      [letter]: typeof rawMbtiScores[letter] === "number" ? (rawMbtiScores[letter] as number) : 0,
    }),
    {} as InterestQuizScores["mbti"]
  );

  const hollandRanking = rankHollandGroups(holland);
  const hollandTop = hollandRanking.slice(0, 3).map((item) => item.id);
  const hollandCode = hollandRanking
    .slice(0, 3)
    .map((item) => item.letter)
    .join("");
  const mbtiPairs = buildMbtiPairs(mbti, mbtiDetail);

  return {
    version: 1,
    completedAt: record.completedAt,
    answers: record.answers as InterestQuizAnswer[],
    scores: { holland, mbti },
    hollandRanking,
    hollandTop,
    hollandCode,
    hollandTieNote: buildHollandTieNote(hollandRanking),
    mbtiType: `${mbtiDetail.EI}${mbtiDetail.SN}${mbtiDetail.TF}${mbtiDetail.JP}`,
    mbtiDetail,
    mbtiPairs,
    mbtiTieNote: buildMbtiTieNote(mbtiPairs),
    summaryText: record.summaryText,
    analysis: {
      personality: analysis.personality,
      interests: analysis.interests,
      careerFit:
        typeof analysis.careerFit === "string" ? analysis.careerFit : undefined,
      advice: typeof analysis.advice === "string" ? analysis.advice : undefined,
      environment: analysis.environment,
      source: analysis.source === "ai" ? "ai" : "fallback",
      generatedAt:
        typeof analysis.generatedAt === "string"
          ? analysis.generatedAt
          : record.completedAt,
    },
  };
}

export function formatMbtiDetail(detail: InterestQuizResult["mbtiDetail"]): string {
  const labels: Record<keyof InterestQuizResult["mbtiDetail"], string> = {
    EI: "Hướng năng lượng",
    SN: "Cách tiếp nhận thông tin",
    TF: "Cách ra quyết định",
    JP: "Cách sắp xếp công việc",
  };
  return (Object.keys(labels) as (keyof typeof labels)[])
    .map((key) => `${labels[key]}: ${detail[key]}`)
    .join(" · ");
}
