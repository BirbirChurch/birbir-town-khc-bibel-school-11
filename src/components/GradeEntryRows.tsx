import React, { useCallback } from 'react';
import { OFFICIAL_GRADING_SCALE } from '../data/initialData.ts';
import { AssessmentCriterionItem, GradeBreakdown, Student } from '../types.ts';
import {
  calculateGradeDetails,
  getCriterionScore,
  getEffectiveGradeValues
} from '../utils/gradeCalculations.ts';
import { FastScoreInput, FastTextInput } from './FastScoreInput.tsx';
import { useLanguage, formatCriterionLabel, formatGradeDesc } from '../utils/i18n.tsx';

export const ENTRY_CRITERIA_COLORS = [
  { border: 'border-emerald-300', focus: 'focus:ring-emerald-700' },
  { border: 'border-cyan-300', focus: 'focus:ring-cyan-700' },
  { border: 'border-indigo-300', focus: 'focus:ring-indigo-700' },
  { border: 'border-amber-300', focus: 'focus:ring-amber-700' },
  { border: 'border-purple-300', focus: 'focus:ring-purple-700' },
  { border: 'border-rose-300', focus: 'focus:ring-rose-700' },
  { border: 'border-teal-300', focus: 'focus:ring-teal-700' },
  { border: 'border-orange-300', focus: 'focus:ring-orange-700' }
];

export function getEntryCriterionColor(index: number) {
  return ENTRY_CRITERIA_COLORS[index % ENTRY_CRITERIA_COLORS.length];
}

// Hoisted static <option> lists so React reuses VDOM elements across all rows without per-row allocations
const STATIC_DESKTOP_SCALE_OPTIONS = OFFICIAL_GRADING_SCALE.map((tier) => (
  <option key={tier.letter} value={tier.letter}>
    {tier.letter} ({tier.points === 3.7 ? '3.70' : tier.points.toFixed(2)}) — {tier.min}%–{tier.max}%
  </option>
));

interface TeacherRowProps {
  student: Student;
  rowIndex: number;
  breakdown: GradeBreakdown | undefined;
  activeItems: AssessmentCriterionItem[];
  totalActiveWeight: number;
  onCriterionScoreChange: (
    studentUid: string,
    itemId: string,
    val: string,
    maxVal: number,
    itemIndex: number
  ) => void;
  onCustomTotalChange: (studentUid: string, val: string) => void;
  onCustomLetterChange: (studentUid: string, letter: string) => void;
  onCustomDescChange: (studentUid: string, desc: string) => void;
  onCellKeyDown: (e: React.KeyboardEvent<HTMLElement>, r: number, c: number) => void;
}

const EMPTY_BREAKDOWN: GradeBreakdown = { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };

export const TeacherGradeDesktopRow: React.FC<TeacherRowProps> = React.memo(
  ({
    student,
    rowIndex,
    breakdown,
    activeItems,
    onCriterionScoreChange,
    onCustomTotalChange,
    onCustomLetterChange,
    onCustomDescChange,
    onCellKeyDown
  }) => {
    const { lang, t } = useLanguage();
    const g = breakdown || EMPTY_BREAKDOWN;
    const partsSum = activeItems.reduce(
      (sum, it, itIdx) => sum + getCriterionScore(g, it.id, itIdx),
      0
    );
    const hasParts = partsSum > 0;
    const hasCustomTotal = typeof g.customTotal === 'number' && !Number.isNaN(g.customTotal);
    const eff = getEffectiveGradeValues(g, activeItems);
    const effectiveTotal = hasCustomTotal ? g.customTotal! : partsSum;
    const autoGrade = calculateGradeDetails(effectiveTotal);
    const defaultDesc = eff.hasAny ? formatGradeDesc(autoGrade.desc, lang) : t('አልተሞላም', 'Not Entered');

    const totalCellValue = hasCustomTotal
      ? g.customTotal === 0
        ? undefined
        : g.customTotal
      : hasParts
      ? partsSum
      : undefined;

    const handleSelectChange = useCallback(
      (e: React.ChangeEvent<HTMLSelectElement>) => {
        onCustomLetterChange(student.uid, e.target.value);
      },
      [onCustomLetterChange, student.uid]
    );

    const handleSelectKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLSelectElement>) => {
        onCellKeyDown(e, rowIndex, activeItems.length + 1);
      },
      [onCellKeyDown, rowIndex, activeItems.length]
    );

    return (
      <tr className="hover:bg-slate-50/80">
        <td className="p-2 sm:p-2.5 font-mono text-slate-400 whitespace-nowrap">{rowIndex + 1}</td>
        <td className="p-2 sm:p-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">{student.id}</td>
        <td
          className="p-2 sm:p-2.5 font-bold text-slate-900 sticky left-0 z-10 bg-white shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] max-w-[150px] sm:max-w-[240px] md:max-w-none"
          title={student.name}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate">{student.name}</span>
            {student.graduationStatus === 'DROPPED_OUT' && (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-rose-100 text-rose-800 border border-rose-300 shrink-0">
                {t('ያቋረጠ', 'Drop')}
              </span>
            )}
            {student.studyMode === 'SELECTIVE' && (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-violet-100 text-violet-800 border border-violet-300 shrink-0">
                {t('መርጦ', 'Sel')}
              </span>
            )}
          </div>
        </td>

        {activeItems.map((item, itemIdx) => {
          const color = getEntryCriterionColor(itemIdx);
          const score = getCriterionScore(g, item.id, itemIdx);
          return (
            <td key={item.id} className="p-1.5 sm:p-2 text-center">
              <FastScoreInput
                value={score}
                min={0}
                max={item.max}
                step="0.5"
                placeholder="—"
                dataCellR={rowIndex}
                dataCellC={itemIdx}
                studentUid={student.uid}
                itemId={item.id}
                itemIndex={itemIdx}
                onCommitScore={onCriterionScoreChange}
                onNavigateCell={onCellKeyDown}
                className={`compact-cell-input w-16 min-h-[36px] sm:min-h-0 px-1.5 py-1 text-center font-mono font-bold text-xs border ${color.border} rounded-lg ${color.focus} bg-white placeholder:text-slate-300 focus:ring-2 focus:ring-amber-500`}
                title={`${formatCriterionLabel(item.label, lang)} (${t('ከ', 'Out of')} ${item.max}%) — ${t('በክይቦርድ ቀስቶች መንቀሳቀስ ይችላሉ', 'Use arrow keys to navigate')}`}
              />
            </td>
          );
        })}

        <td className="p-1 text-center bg-emerald-50/10 border-r border-dashed border-emerald-100"></td>

        <td className="p-1.5 sm:p-2 text-center">
          <div className="relative inline-block">
            <FastScoreInput
              value={totalCellValue}
              emptyAsZero={false}
              min={0}
              max={100}
              step="0.5"
              placeholder="—"
              dataCellR={rowIndex}
              dataCellC={activeItems.length}
              studentUid={student.uid}
              onCommitStudentValue={onCustomTotalChange}
              onNavigateCell={onCellKeyDown}
              className={`compact-cell-input w-18 min-h-[36px] sm:min-h-0 px-1.5 py-1 text-center font-mono font-black text-xs rounded-lg border focus:ring-2 focus:ring-emerald-700 ${
                hasCustomTotal
                  ? 'border-indigo-400 bg-indigo-50/80 text-indigo-950 font-extrabold ring-1 ring-indigo-300'
                  : 'border-emerald-300 bg-emerald-50/50 text-emerald-900'
              } placeholder:text-slate-300`}
              title={
                hasCustomTotal
                  ? t('በቀጥታ በመምህሩ የተሞላ ድምር (Custom Total)። ለማስላት ባዶ አድርገው ይተዉት።', 'Custom Total entered manually. Clear to auto-calculate.')
                  : t('የተደመረ ድምር (በቀጥታ መተየብም ይችላሉ)', 'Auto-summed total (or type custom total)')
              }
            />
            {hasCustomTotal && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2" title={t('በእጅ የተሞላ ድምር', 'Manually entered total')}>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-600"></span>
              </span>
            )}
          </div>
        </td>

        <td className="p-1.5 sm:p-2 text-center">
          <select
            data-cell-r={rowIndex}
            data-cell-c={activeItems.length + 1}
            onKeyDown={handleSelectKeyDown}
            value={g.customLetter || ''}
            onChange={handleSelectChange}
            className={`compact-cell-input w-22 sm:w-20 min-h-[36px] sm:min-h-0 px-1 py-1 text-center font-black text-xs rounded-lg border focus:ring-2 focus:ring-amber-500 cursor-pointer ${
              g.customLetter
                ? 'bg-amber-100/90 text-amber-950 border-amber-400 font-extrabold ring-1 ring-amber-300'
                : 'bg-amber-50/50 text-amber-900 border-amber-300'
            }`}
            title={t('የፊደል ደረጃን ኤዲት ማድረግ ይችላሉ', 'Override letter grade')}
          >
            <option value="">{eff.hasAny ? `${autoGrade.letter} (${t('አውቶ', 'Auto')})` : `— (${t('አውቶ', 'Auto')})`}</option>
            {STATIC_DESKTOP_SCALE_OPTIONS}
          </select>
        </td>

        <td className="p-1.5 sm:p-2 text-center">
          <FastTextInput
            value={g.customDesc !== undefined ? g.customDesc : ''}
            placeholder={defaultDesc}
            dataCellR={rowIndex}
            dataCellC={activeItems.length + 2}
            studentUid={student.uid}
            onCommitStudentValue={onCustomDescChange}
            onNavigateCell={onCellKeyDown}
            className={`compact-cell-input w-32 min-h-[36px] sm:min-h-0 px-2 py-1 text-xs text-slate-800 rounded-lg border focus:ring-2 focus:ring-emerald-700 placeholder:text-slate-400 font-medium ${
              g.customDesc
                ? 'bg-blue-50/80 border-blue-400 text-blue-950 ring-1 ring-blue-300'
                : 'bg-white border-slate-300'
            }`}
            title={t('ትርጉሙን ወይም ልዩ አስተያየቱን ኤዲት ማድረግ ይችላሉ', 'Edit description or custom remark')}
          />
        </td>
      </tr>
    );
  }
);
TeacherGradeDesktopRow.displayName = 'TeacherGradeDesktopRow';

interface StandardRowProps {
  student: Student;
  rowIndex?: number;
  breakdown: GradeBreakdown | undefined;
  criteria: AssessmentCriterionItem[];
  onScoreChange: (
    studentUid: string,
    itemId: string,
    val: string,
    maxVal: number,
    itemIndex: number
  ) => void;
  onCellKeyDown?: (e: React.KeyboardEvent<HTMLElement>, r: number, c: number) => void;
}

export const StandardGradeDesktopRow: React.FC<StandardRowProps> = React.memo(
  ({ student, rowIndex, breakdown, criteria, onScoreChange, onCellKeyDown }) => {
    const { lang, t } = useLanguage();
    const g = breakdown || EMPTY_BREAKDOWN;
    const eff = getEffectiveGradeValues(g, criteria);

    return (
      <tr className="hover:bg-slate-50">
        <td className="p-2 sm:p-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">{student.id}</td>
        <td
          className="p-2 sm:p-2.5 font-bold text-slate-900 sticky left-0 bg-white z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] max-w-[150px] sm:max-w-[240px] md:max-w-none"
          title={student.name}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate">{student.name}</span>
            {student.graduationStatus === 'DROPPED_OUT' && (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-rose-100 text-rose-800 border border-rose-300 shrink-0">
                {t('ያቋረጠ', 'Drop')}
              </span>
            )}
            {student.studyMode === 'SELECTIVE' && (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-violet-100 text-violet-800 border border-violet-300 shrink-0">
                {t('መርጦ', 'Sel')}
              </span>
            )}
          </div>
        </td>
        {criteria.map((it, idx) => {
          const score = getCriterionScore(g, it.id, idx);
          const color = getEntryCriterionColor(idx);
          return (
            <td key={it.id} className="p-1.5 text-center">
              <FastScoreInput
                value={score}
                min={0}
                max={it.max}
                step="0.5"
                placeholder="—"
                dataCellR={rowIndex}
                dataCellC={idx}
                studentUid={student.uid}
                itemId={it.id}
                itemIndex={idx}
                onCommitScore={onScoreChange}
                onNavigateCell={onCellKeyDown}
                className={`compact-cell-input w-15 sm:w-14 min-h-[36px] sm:min-h-0 px-1 py-1 text-center font-mono text-xs border ${color.border} rounded bg-white placeholder:text-slate-300`}
                title={`${formatCriterionLabel(it.label, lang)} (${it.max}%)`}
              />
            </td>
          );
        })}
        <td className="p-2 sm:p-2.5 text-center font-black font-mono text-emerald-800 whitespace-nowrap">
          {eff.hasAny ? eff.total : '—'}
        </td>
        <td className="p-2 sm:p-2.5 text-center font-black text-amber-700 whitespace-nowrap">
          {eff.hasAny ? eff.letter : '—'}
        </td>
        <td className="p-2 sm:p-2.5 text-center font-bold font-mono whitespace-nowrap">
          {eff.hasAny ? eff.points.toFixed(2) : '—'}
        </td>
      </tr>
    );
  }
);
StandardGradeDesktopRow.displayName = 'StandardGradeDesktopRow';
