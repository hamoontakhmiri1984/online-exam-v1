import type { Exam } from '../../api/examApi';
import type { DashboardSummary } from '../../api/examAttemptApi';

export function getTodayJalali(): string {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  return `${get('weekday')}، ${get('day')} ${get('month')} ${get('year')}`;
}

function jalaliMonthInfo(iso: string): { label: string; sortKey: number } {
  const date = new Date(iso);
  const longParts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    month: 'long',
  }).formatToParts(date);
  const numericParts = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date);

  const label = longParts.find((p) => p.type === 'month')?.value ?? '';
  const year = Number(numericParts.find((p) => p.type === 'year')?.value ?? 0);
  const month = Number(
    numericParts.find((p) => p.type === 'month')?.value ?? 0,
  );

  return { label, sortKey: year * 100 + month };
}

export function countParticipants(
  summary: DashboardSummary,
  examId: string,
): number {
  return (
    summary.participantsByExam.find((item) => item.examId === examId)
      ?.participants ?? 0
  );
}

export function buildAverageScorePercent(summary: DashboardSummary): number {
  return summary.averageScorePercent;
}

export function buildRecentExams(exams: Exam[], limit = 5): Exam[] {
  return [...exams]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export function buildTopExamsData(
  exams: Exam[],
  summary: DashboardSummary,
  limit = 5,
): { label: string; participants: number }[] {
  return exams
    .map((exam) => ({
      label: exam.title,
      participants: countParticipants(summary, exam.id),
    }))
    .filter((point) => point.participants > 0)
    .sort((a, b) => b.participants - a.participants)
    .slice(0, limit);
}

export function buildProgressData(
  summary: DashboardSummary,
  monthsToShow = 6,
): { label: string; averageScore: number }[] {
  return summary.monthlyProgress
    .map((month) => ({
      ...jalaliMonthInfo(month.month),
      averageScore: month.averageScore,
    }))
    .sort((a, b) => a.sortKey - b.sortKey)
    .slice(-monthsToShow)
    .map(({ label, averageScore }) => ({ label, averageScore }));
}
