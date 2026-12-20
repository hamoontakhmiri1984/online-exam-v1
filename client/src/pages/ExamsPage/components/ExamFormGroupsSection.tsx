import { UsersRound } from 'lucide-react';
import type { Group } from '../../../api/groupApi';

type ExamFormGroupsSectionProps = {
  availableGroups: Group[];
  groupIds: string[];
  groupsError: boolean;
  onToggleGroup: (id: string) => void;
};

export default function ExamFormGroupsSection({
  availableGroups,
  groupIds,
  groupsError,
  onToggleGroup,
}: ExamFormGroupsSectionProps) {
  return (
    <section aria-labelledby="exam-groups-heading" className="mt-2.5 min-w-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 id="exam-groups-heading" className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white">
                    گروه‌های مجاز به دیدن آزمون
                    <UsersRound size={17} className="shrink-0 text-brand-ink dark:text-brand-300" />
                  </h3>
                  <p className="mt-0.5 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                    فقط گروه‌های انتخاب‌شده می‌توانند آزمون را مشاهده کنند.
                  </p>
                </div>
                {availableGroups.length > 0 && (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    {groupIds.length.toLocaleString('fa-IR')} از {availableGroups.length.toLocaleString('fa-IR')} گروه
                  </span>
                )}
              </div>

              {groupsError && (
                <p role="alert" className="mb-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
                  حداقل یک گروه را انتخاب کنید.
                </p>
              )}

              {availableGroups.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-3 py-3 text-center text-xs text-slate-400 dark:border-slate-700">
                  هنوز هیچ گروهی نساخته‌اید؛ ابتدا از صفحه گروه‌ها یک گروه بسازید.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {availableGroups.map((group) => {
                    const checked = groupIds.includes(group.id);
                    return (
                      <label
                        key={group.id}
                        className={`flex min-w-0 min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${checked
                          ? 'border-brand-300 bg-brand-50 text-brand-ink dark:border-slate-700 dark:bg-slate-800 dark:text-brand-200'
                          : 'border-slate-200 bg-white/80 text-slate-600 hover:border-brand-200 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleGroup(group.id)}
                          className="h-4 w-4 shrink-0 rounded  focus-visible:outline-2 focus-visible:outline-brand-400"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {group.name}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>
  );
}
