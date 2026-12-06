import { useEffect, useState } from 'react';
import { getCurrentUser } from '../../api/authApi';
import { getExams, type Exam } from '../../api/examApi';
import { getStudents, type Student } from '../../api/studentApi';
import {
  getDashboardSummary,
  type DashboardSummary,
} from '../../api/examAttemptApi';
import useGroups from '../../hooks/useGroups';
import useScope from '../../hooks/useScope';
import useAsyncData from '../../hooks/useAsyncData';

function useDashboardData() {
  const user = getCurrentUser();

  const {
    data: allExams,
    error: examsError,
    clearError: clearExamsError,
  } = useAsyncData(getExams, [] as Exam[], 'دریافت آزمون‌ها با خطا مواجه شد');
  // Students are not authorized to fetch the student directory.
  const {
    data: allStudents,
    error: studentsError,
    clearError: clearStudentsError,
  } = useAsyncData(
    getStudents,
    [] as Student[],
    'دریافت دانشجویان با خطا مواجه شد',
    user?.role !== 'Student'
  );

  const { groups, visibleGroups, visibleGroupIds, currentUser } = useGroups();
  const { visibleItems: exams } = useScope(allExams, (exam) => exam.groupIds, {
    visibleGroupIds,
    currentUser,
  });

  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary>({
    completedAttemptCount: 0,
    averageScorePercent: 0,
    participantsByExam: [],
    monthlyProgress: [],
  });
  const [attemptsError, setAttemptsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getDashboardSummary()
      .then((data) => {
        if (cancelled) return;
        setDashboardSummary(data);
        setAttemptsError(null);
      })
      .catch(() => {
        if (!cancelled) {
          setAttemptsError('دریافت نتایج آزمون‌ها با خطا مواجه شد');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.role]);

  const error = examsError ?? studentsError ?? attemptsError;
  const clearError =
    examsError != null
      ? clearExamsError
      : studentsError != null
      ? clearStudentsError
      : () => setAttemptsError(null);

  const relevantGroups =
    currentUser?.role === 'SuperAdmin' ? groups : visibleGroups;

  const studentCount =
    currentUser?.role === 'SuperAdmin'
      ? allStudents.length
      : allStudents.filter((s) =>
          relevantGroups.some((g) => g.studentIds.includes(s.id))
        ).length;

  return { user, exams, dashboardSummary, studentCount, error, clearError };
}

export default useDashboardData;
