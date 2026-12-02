import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Brain,
  Briefcase,
  CheckCircle2,
  Compass,
  GraduationCap,
  Lightbulb,
  Loader2,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  INTEREST_QUIZ_QUESTIONS,
  buildFallbackInterestAnalysis,
  buildInterestQuizResult,
  evaluateInterestQuiz,
  formatMbtiDetail,
  hollandGroupNames,
  sanitizeInterestQuiz,
} from "../../data/interestQuiz";
import { requestInterestProfileAnalysis } from "../../services/ai";
import type {
  InterestQuizAnswer,
  InterestQuizResult,
  Student,
  StudentUpdateHandler,
} from "../../types";

interface InterestQuizProps {
  student: Student;
  onUpdateStudent: StudentUpdateHandler;
}

const ANALYSIS_BLOCKS: {
  key: "personality" | "interests" | "careerFit" | "advice" | "environment";
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}[] = [
  {
    key: "personality",
    title: "1. Kiểu tính cách MBTI & mã Holland hình thành từ lựa chọn của em",
    icon: Brain,
    accent: "bg-[#B3DEE2]/45 text-[#133C42]",
  },
  {
    key: "interests",
    title: "2. Nhóm sở thích & hứng thú nghề nghiệp nổi trội (Holland)",
    icon: Briefcase,
    accent: "bg-[#EFCFE3]/70 text-[#4A1A2C]",
  },
  {
    key: "careerFit",
    title: "3. Đối chiếu nhóm ngành & môi trường làm việc phù hợp",
    icon: Compass,
    accent: "bg-[#FCE7CF] text-[#5A3410]",
  },
  {
    key: "advice",
    title: "4. Lời khuyên cá nhân hóa cho em",
    icon: Lightbulb,
    accent: "bg-[#FFF3C4] text-[#5A4300]",
  },
  {
    key: "environment",
    title: "5. Gợi mở môi trường học tập & hướng khám phá tiếp theo",
    icon: GraduationCap,
    accent: "bg-[#EAF2D7] text-[#223A1E]",
  },
];

export const InterestQuiz: React.FC<InterestQuizProps> = ({
  student,
  onUpdateStudent,
}) => {
  // Giữ bản kết quả vừa tính trong state cục bộ để màn hình kết quả không bị
  // làn đồng bộ nền cũ ghi đè ngay sau khi nộp bài. Chỉ xoá khi bấm "Làm lại".
  const [justFinished, setJustFinished] =
    useState<InterestQuizResult | null>(null);
  const savedResult =
    justFinished ?? sanitizeInterestQuiz(student.profile.interestQuiz);
  const [mode, setMode] = useState<"overview" | "quiz" | "analyzing">(
    "overview"
  );
  const [answers, setAnswers] = useState<Record<string, "A" | "B">>({});
  const [index, setIndex] = useState(0);
  const [notice, setNotice] = useState("");
  const finishingRef = useRef(false);
  const healedRef = useRef<string | null>(null);

  // Nếu hồ sơ trong state bị luồng đồng bộ khác làm mất kết quả vừa nộp, ghi
  // lại đúng một lần từ bản local (không ghi đè khi hồ sơ đã có kết quả khác).
  useEffect(() => {
    if (!justFinished) return;
    if (healedRef.current === justFinished.completedAt) return;
    const stored = sanitizeInterestQuiz(student.profile.interestQuiz);
    if (stored) return;
    healedRef.current = justFinished.completedAt;
    onUpdateStudent(
      (latest) => ({
        ...latest,
        profile: {
          ...latest.profile,
          interestQuiz: justFinished,
          hollandSelectedIds: justFinished.hollandTop,
          hollandSummaryText: justFinished.summaryText,
        },
      }),
      student.id
    );
  }, [justFinished, student, onUpdateStudent]);

  const question = INTEREST_QUIZ_QUESTIONS[index];
  const selected = question ? answers[question.id] : undefined;
  const answeredCount = INTEREST_QUIZ_QUESTIONS.filter(
    (item) => answers[item.id]
  ).length;

  const startQuiz = () => {
    setAnswers({});
    setIndex(0);
    setNotice("");
    setJustFinished(null);
    healedRef.current = null;
    finishingRef.current = false;
    setMode("quiz");
  };

  const selectOption = (choice: "A" | "B") => {
    setAnswers((prev) => ({ ...prev, [question.id]: choice }));
  };

  const collectAnswers = (): InterestQuizAnswer[] =>
    INTEREST_QUIZ_QUESTIONS.flatMap((item) => {
      const choice = answers[item.id];
      const option = item.options.find((candidate) => candidate.key === choice);
      if (!choice || !option) return [];
      return [{ questionId: item.id, choice, tag: option.tag }];
    });

  const finishQuiz = async () => {
    if (finishingRef.current) return;
    const answerList = collectAnswers();
    if (answerList.length < INTEREST_QUIZ_QUESTIONS.length) {
      setNotice("Em cần trả lời đủ 20 câu trước khi xem phân tích.");
      return;
    }

    finishingRef.current = true;
    setNotice("");
    setMode("analyzing");
    const evaluation = evaluateInterestQuiz(answerList);
    let analysis;
    try {
      const answerDetails = answerList.flatMap((answer) => {
        const question = INTEREST_QUIZ_QUESTIONS.find(
          (item) => item.id === answer.questionId
        );
        const option = question?.options.find(
          (candidate) => candidate.key === answer.choice
        );
        if (!question || !option) return [];
        return [
          {
            question: question.prompt,
            choice: option.key,
            choiceText: option.text,
          },
        ];
      });
      const aiAnalysis = await requestInterestProfileAnalysis({
        studentCode: student.fullName,
        className: student.className,
        mbtiType: evaluation.mbtiType,
        mbtiDetail: evaluation.mbtiDetail,
        mbtiPairs: evaluation.mbtiPairs.map((pair) => ({
          pair: pair.pair,
          label: pair.label,
          left: pair.left,
          right: pair.right,
          leftScore: pair.leftScore,
          rightScore: pair.rightScore,
          leftPercent: pair.leftPercent,
          rightPercent: pair.rightPercent,
          dominant: pair.dominant,
        })),
        hollandCode: evaluation.hollandCode,
        hollandRanking: evaluation.hollandRanking.map((group) => ({
          letter: group.letter,
          name: group.name,
          score: group.score,
        })),
        hollandTop: evaluation.hollandRanking.slice(0, 3).map((group) => ({
          letter: group.letter,
          name: group.name,
          score: group.score,
        })),
        hollandTieNote: evaluation.hollandTieNote,
        mbtiTieNote: evaluation.mbtiTieNote,
        answers: answerDetails,
      });
      analysis = {
        ...aiAnalysis,
        source: "ai" as const,
        generatedAt: new Date().toLocaleString("vi-VN", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }),
      };
    } catch {
      analysis = buildFallbackInterestAnalysis(evaluation, answerList);
    }

    const result = buildInterestQuizResult(answerList, analysis);
    // Đặt bản kết quả vào state cục bộ trước để màn hình hiển thị ngay, sau đó
    // mới ghi vào hồ sơ học sinh (state chung + persist/đồng bộ nền).
    setJustFinished(result);
    onUpdateStudent(
      (latest) => ({
        ...latest,
        profile: {
          ...latest.profile,
          interestQuiz: result,
          hollandSelectedIds: result.hollandTop,
          hollandSummaryText: result.summaryText,
        },
      }),
      student.id
    );
    setMode("overview");
    finishingRef.current = false;
  };

  if (mode === "analyzing") {
    return (
      <section className="bg-white dark:bg-[#17222C] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="max-w-xl mx-auto text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EFCFE3]/70 dark:bg-[#EFCFE3]/15 flex items-center justify-center text-[#9D2950]">
            <Loader2 className="w-7 h-7 animate-spin" />
          </div>
          <h3 className="text-lg font-bold">Đang tổng hợp kết quả khám phá bản thân</h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Hệ thống đang tính điểm 6 nhóm Holland, ghép mã Holland 3 chữ cái,
            so sánh 4 cặp xu hướng MBTI để ghép kiểu 4 chữ cái, rồi nhờ AI diễn
            giải thành các khối nhận định riêng cho chính bài làm của em. Nếu AI
            tạm mất kết nối, hệ thống sẽ tự dựng bản phân tích dự phòng theo đúng
            mã của em để em vẫn có kết quả.
          </p>
        </div>
      </section>
    );
  }

  if (mode === "quiz") {
    return (
      <section className="bg-white dark:bg-[#17222C] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFCFE3]/70 dark:bg-[#EFCFE3]/15 flex items-center justify-center text-[#4A1A2C] dark:text-[#EFCFE3]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold">
                Lớp 2. Hứng thú nghề nghiệp
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Chọn phương án giống em nhất ở từng câu. Không có đáp án đúng/sai.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMode("overview")}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Thoát bài làm
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span>Câu {index + 1}/20</span>
            <span>Đã trả lời {answeredCount}/20</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#E27396] transition-all"
              style={{
                width: `${((index + 1) / INTEREST_QUIZ_QUESTIONS.length) * 100}%`,
              }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#EFCFE3] dark:border-slate-700 bg-[#FDF7FA] dark:bg-[#0F171E] p-4 sm:p-5 space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9D2950] dark:text-[#EA9AB2]">
            Câu hỏi {index + 1}
          </p>
          <p className="text-base sm:text-lg font-semibold leading-relaxed text-[#1D242B] dark:text-white">
            {question.prompt}
          </p>
          <div className="grid grid-cols-1 gap-3">
            {question.options.map((option) => {
              const isSelected = selected === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => selectOption(option.key)}
                  className={`text-left p-4 rounded-xl border flex items-start gap-3 transition-colors min-h-[56px] ${
                    isSelected
                      ? "bg-[#EFCFE3]/55 dark:bg-[#E27396]/15 border-[#E27396]"
                      : "bg-white dark:bg-[#17222C] border-slate-200 dark:border-slate-700 hover:border-[#EA9AB2]"
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 text-xs font-bold ${
                      isSelected
                        ? "bg-[#E27396] border-[#E27396] text-[#1D1519]"
                        : "border-slate-400 dark:border-slate-600 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {option.key}
                  </span>
                  <span className="text-sm leading-relaxed">{option.text}</span>
                </button>
              );
            })}
          </div>
        </div>

        {notice && (
          <p className="text-sm font-medium text-[#9D2950] dark:text-[#EA9AB2]">
            {notice}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((prev) => Math.max(0, prev - 1))}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-4 h-4" />
            Quay lại
          </button>

          {index < INTEREST_QUIZ_QUESTIONS.length - 1 ? (
            <button
              type="button"
              disabled={!selected}
              onClick={() => setIndex((prev) => prev + 1)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E27396] hover:bg-[#EA9AB2] text-[#1D1519] text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Tiếp theo
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!selected}
              onClick={finishQuiz}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E27396] hover:bg-[#EA9AB2] text-[#1D1519] text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Sparkles className="w-4 h-4" />
              Xem phân tích khám phá bản thân
            </button>
          )}
        </div>
      </section>
    );
  }

  if (savedResult) {
    return (
      <section className="bg-white dark:bg-[#17222C] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFCFE3]/70 dark:bg-[#EFCFE3]/15 flex items-center justify-center text-[#4A1A2C] dark:text-[#EFCFE3]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold">
                Lớp 2. Hứng thú nghề nghiệp
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Kết quả 20 câu đan xen Holland & MBTI · {savedResult.completedAt}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={startQuiz}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E27396] text-[#9D2950] dark:text-[#EA9AB2] text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#EFCFE3]/30"
          >
            <RotateCcw className="w-4 h-4" />
            Làm lại trắc nghiệm
          </button>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#EFCFE3]/60 via-[#EA9AB2]/25 to-[#B3DEE2]/35 dark:from-[#E27396]/15 dark:via-[#17222C] dark:to-[#B3DEE2]/10 border border-[#EA9AB2]/50 dark:border-slate-700 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="px-3 py-1.5 rounded-full bg-white/80 dark:bg-[#0F171E] text-sm font-bold text-[#9D2950] dark:text-[#EA9AB2]">
              Kiểu MBTI: {savedResult.mbtiType}
            </span>
            <span className="px-3 py-1.5 rounded-full bg-[#EAF2D7] text-sm font-bold text-[#223A1E]">
              Mã Holland: {savedResult.hollandCode}
            </span>
            <span className="px-3 py-1.5 rounded-full bg-white/70 dark:bg-[#0F171E] text-xs font-semibold text-[#4A1A2C] dark:text-[#EFCFE3]">
              Nổi trội: {hollandGroupNames(savedResult.hollandTop)}
            </span>
            <span className="px-3 py-1.5 rounded-full bg-white/70 dark:bg-[#0F171E] text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {savedResult.analysis.source === "ai"
                ? "Phân tích cá nhân hóa bởi AI"
                : "Phân tích dự phòng theo mã của em khi AI chưa kết nối"}
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
            {formatMbtiDetail(savedResult.mbtiDetail)}
          </p>
          {savedResult.hollandTieNote && (
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <span className="font-semibold">Cách xếp hạng Holland: </span>
              {savedResult.hollandTieNote}
            </p>
          )}
          {savedResult.mbtiTieNote && (
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <span className="font-semibold">Lưu ý cặp MBTI cân bằng: </span>
              {savedResult.mbtiTieNote}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Xếp hạng 6 nhóm Holland (mã {savedResult.hollandCode})
            </p>
            {savedResult.hollandRanking.map((group, index) => (
              <div key={group.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-semibold">
                    <span className="inline-flex w-5 h-5 mr-1.5 items-center justify-center rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {group.letter}
                    </span>
                    {index < 3 ? `${index + 1}. ` : ""}
                    {group.name}
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {group.score} điểm
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      index < 3 ? "bg-[#E27396]" : "bg-slate-300 dark:bg-slate-600"
                    }`}
                    style={{
                      width: `${(group.score / 4) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2.5">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              4 cặp xu hướng MBTI
            </p>
            {savedResult.mbtiPairs.map((pair) => (
              <div key={pair.pair} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {pair.label}
                  </span>
                  <span className="font-semibold tabular-nums">
                    <span
                      className={
                        pair.dominant === pair.left
                          ? "font-bold text-[#9D2950] dark:text-[#EA9AB2]"
                          : "text-slate-500 dark:text-slate-400"
                      }
                    >
                      {pair.left} {pair.leftScore} ({pair.leftPercent}%)
                    </span>
                    <span className="text-slate-400"> · </span>
                    <span
                      className={
                        pair.dominant === pair.right
                          ? "font-bold text-[#9D2950] dark:text-[#EA9AB2]"
                          : "text-slate-500 dark:text-slate-400"
                      }
                    >
                      {pair.right} {pair.rightScore} ({pair.rightPercent}%)
                    </span>
                  </span>
                </div>
                <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full bg-[#EA9AB2]"
                    style={{ width: `${pair.leftPercent}%` }}
                  />
                  <div
                    className="h-full bg-[#B3DEE2]"
                    style={{ width: `${pair.rightPercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {ANALYSIS_BLOCKS.map((block) => {
            const text = savedResult.analysis[block.key];
            if (!text) return null;
            const Icon = block.icon;
            return (
              <div
                key={block.key}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#FAFBFD] dark:bg-[#0F171E] p-4 space-y-2"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${block.accent}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <p className="text-sm font-bold leading-snug">{block.title}</p>
                </div>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {text}
                </p>
              </div>
            );
          })}
        </div>

        <div className="flex items-start gap-2 rounded-xl bg-[#EAF2D7]/70 dark:bg-[#EAF2D7]/10 border border-[#EAF2D7] dark:border-slate-700 p-3.5 text-xs leading-relaxed text-[#223A1E] dark:text-[#EAF2D7]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Kết quả này đã được lưu vào hồ sơ và sẽ xuất hiện trong Hồ sơ tổng hợp
            AI gửi tới giáo viên và phụ huynh. Đây là gợi ý để em tự quan sát thêm,
            không phải nhãn cố định hay quyết định thay em.
          </span>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white dark:bg-[#17222C] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#EFCFE3]/70 dark:bg-[#EFCFE3]/15 flex items-center justify-center text-[#4A1A2C] dark:text-[#EFCFE3]">
          <Sparkles className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-base sm:text-lg font-bold">
            Lớp 2. Hứng thú nghề nghiệp
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Trắc nghiệm tương tác 20 câu, đan xen Holland (RIASEC) và MBTI.
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-[#FDF7FA] dark:bg-[#0F171E] border border-[#EFCFE3] dark:border-slate-700 p-4 sm:p-5 space-y-3">
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          Mỗi câu có hai phương án A và B. Em chọn phương án giống mình nhất, không
          có đáp án đúng hay sai. Khoảng 5–7 phút cho 20 câu.
        </p>
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300">
          <li className="rounded-lg bg-white/80 dark:bg-[#17222C] border border-slate-200 dark:border-slate-700 p-3">
            Holland xếp hạng 6 nhóm và ghép mã 3 chữ cái trội nhất.
          </li>
          <li className="rounded-lg bg-white/80 dark:bg-[#17222C] border border-slate-200 dark:border-slate-700 p-3">
            MBTI so sánh 4 cặp xu hướng E–I, S–N, T–F, J–P thành kiểu 4 chữ cái.
          </li>
          <li className="rounded-lg bg-white/80 dark:bg-[#17222C] border border-slate-200 dark:border-slate-700 p-3">
            AI diễn giải thành 5 khối nhận định riêng cho bài làm của em.
          </li>
        </ul>
      </div>

      <button
        type="button"
        onClick={startQuiz}
        className="min-h-[48px] px-5 py-3 rounded-xl bg-[#E27396] hover:bg-[#EA9AB2] text-[#1D1519] text-sm font-bold inline-flex items-center gap-2"
      >
        <Sparkles className="w-4 h-4" />
        Bắt đầu 20 câu
      </button>
    </section>
  );
};
