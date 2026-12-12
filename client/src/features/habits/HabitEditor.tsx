import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { habitStarters } from './starters';
import { ChevronDown, Plus } from 'lucide-react';
import { MINUTE_PRESETS, Stepper } from '../../components/Stepper';
import { cadenceLabel, ordinal } from '../../lib/cadence';
import { useDeleteHabit, useGroups, useHabits, useSaveGroup, useSaveHabit } from '../../lib/hooks';
import { HabitIcon, HABIT_ICONS, HABIT_ICON_NAMES, DEFAULT_HABIT_ICON } from '../../lib/habitIcons';
import type { Cadence, EntryTemplate, Habit, HabitKind } from '../../lib/types';
import { TEMPLATE_IDS, templateTitle } from './templates';
import './HabitEditor.css';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Which occurrence of the weekday a monthly habit falls on; 5 = the last. */
const WEEKS: { value: number; label: string }[] = [
  { value: 1, label: '1st' }, { value: 2, label: '2nd' }, { value: 3, label: '3rd' },
  { value: 4, label: '4th' }, { value: 5, label: 'Last' },
];
/** A monthly habit with no week set predates the weekday anchor: default it to
 *  the last of its weekday rather than leaving the picker blank. */
const DEFAULT_ANCHOR_WEEK = 5;
const KINDS: { id: HabitKind; label: string; hint: string }[] = [
  { id: 'time', label: 'Log time', hint: 'Log your goal in one tap or enter the minutes you spent.' },
  { id: 'check', label: 'Just done', hint: 'Check it off without tracking time.' },
  { id: 'abstain', label: 'Avoid', hint: 'Check in at the end of each day you avoided it.' },
];
const CADENCES: { id: Cadence; label: string }[] = [
  { id: 'daily', label: 'Daily' }, { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' },
];
type EditorAction = 'save' | 'delete' | 'group';

export function HabitEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: habits = [] } = useHabits();
  const { data: groups = [] } = useGroups();
  const save = useSaveHabit();
  const del = useDeleteHabit();
  const saveGroup = useSaveGroup();
  const existing = id ? habits.find((h) => h.id === id) : undefined;

  const [params] = useSearchParams();
  const starter = id ? undefined : habitStarters.find(item => item.key === params.get('starter'));
  const [name, setName] = useState(starter?.name ?? '');
  const [icon, setIcon] = useState(starter?.icon ?? DEFAULT_HABIT_ICON);
  const [note, setNote] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [kind, setKind] = useState<HabitKind>(starter?.minutes === 0 ? 'check' : 'time');
  const [cadenceDraft, setCadence] = useState<Cadence>('daily');
  const [anchor, setAnchor] = useState<number | null>(null);
  const [anchorWeek, setAnchorWeek] = useState<number>(DEFAULT_ANCHOR_WEEK);
  const [targetCount, setTargetCount] = useState(1);
  const [template, setTemplate] = useState<EntryTemplate | null>(null);
  const [goal, setGoal] = useState(starter?.minutes || 20);
  const [weekendGoal, setWeekendGoal] = useState(0); // 0 = same as daily goal
  const [vacationGoal, setVacationGoal] = useState(0); // 0 = the habit takes vacation days off
  const [iconOpen, setIconOpen] = useState(false); // the icon grid is tucked away until asked for
  const [moreOpen, setMoreOpen] = useState(false); // note, entry form, group and extra goals
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, setPending] = useState<EditorAction | null>(null);
  const [failed, setFailed] = useState<EditorAction | null>(null);
  const actionInFlight = useRef(false);
  const deleteToggle = useRef<HTMLButtonElement>(null);
  const groupNameDraft = useRef('');
  const cadence = kind === 'abstain' ? 'daily' : cadenceDraft;
  const fieldsLocked = pending === 'save' || pending === 'delete';

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setIcon(existing.emoji ?? DEFAULT_HABIT_ICON);
    setNote(existing.note ?? '');
    setGroupId(existing.groupId);
    setKind(existing.kind ?? 'time');
    setCadence(existing.cadence ?? 'daily');
    // A pre-weekday monthly row stores a day of month in `anchor`; it has no
    // weekday to show, so start the picker on its default rather than on 28.
    setAnchor(existing.cadence === 'monthly' && !existing.anchorWeek ? null : existing.anchor ?? null);
    setAnchorWeek(existing.anchorWeek ?? DEFAULT_ANCHOR_WEEK);
    setTargetCount(existing.targetCount ?? 1);
    setTemplate(existing.template ?? null);
    setGoal(existing.dailyGoalMin ?? 0);
    setWeekendGoal(existing.weekendGoalMin ?? 0);
    setVacationGoal(existing.vacationGoalMin ?? 0);
  }, [existing?.id]);

  async function runAction(action: EditorAction, request: () => Promise<void>) {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setPending(action);
    setFailed((current) => current === action ? null : current);
    try {
      await request();
    } catch {
      setFailed(action);
    } finally {
      actionInFlight.current = false;
      setPending(null);
    }
  }

  function newGroup() {
    if (actionInFlight.current || confirmingDelete) return;
    const newName = window.prompt('New group name (e.g. Morning)', groupNameDraft.current)?.trim();
    if (!newName) return;
    groupNameDraft.current = newName;
    return runAction('group', async () => {
      const group = await saveGroup.mutateAsync({ name: newName, emoji: 'pin', sortOrder: groups.length });
      setGroupId(group.id);
      groupNameDraft.current = '';
    });
  }

  function onSave() {
    if (!name.trim() || confirmingDelete) return;
    return runAction('save', async () => {
      await save.mutateAsync({
        id,
        name: name.trim(),
        emoji: icon,
        note: note.trim() || null,
        groupId,
        kind,
        cadence,
        // A daily habit has no anchor; a weekly one defaults to Monday and a
        // monthly one to Sunday, so it always has a day to surface on.
        anchor: cadence === 'daily' ? null : anchor ?? (cadence === 'weekly' ? 1 : 0),
        // Monthly habits are anchored to a weekday ("last Sunday"), never a
        // number: which weekday the 28th is changes every month.
        anchorWeek: cadence === 'monthly' ? anchorWeek : null,
        targetCount: cadence === 'daily' ? 1 : Math.max(1, targetCount),
        template,
        // Logging a time habit always means "today's goal" (or a typed amount);
        // there is no separate button length to pick any more.
        durations: kind === 'time' && goal > 0 ? [goal] : existing?.durations?.length ? existing.durations : [10],
        defaultDurationMin: kind === 'time' ? (goal > 0 ? goal : existing?.defaultDurationMin ?? 10) : null,
        dailyGoalMin: kind === 'time' && goal > 0 ? goal : null,
        weekendGoalMin: kind === 'time' && weekendGoal > 0 ? weekendGoal : null,
        vacationGoalMin: kind === 'time' ? vacationGoal : null,
      });
      navigate('/habits');
    });
  }

  function toggleDelete() {
    if (actionInFlight.current) return;
    setConfirmingDelete((open) => !open);
    setFailed((current) => current === 'delete' ? null : current);
    deleteToggle.current?.focus();
  }

  function onDelete() {
    if (!existing || !confirmingDelete) return;
    return runAction('delete', async () => {
      await del.mutateAsync(existing.id);
      navigate('/habits');
    });
  }

  // Phrased by the same helper the log modal and detail page use, so the editor
  // states the day in exactly the words the rest of the app will.
  const anchorSummary = cadence === 'daily' || (cadence === 'monthly' && anchor === null)
    ? null
    : cadenceLabel({
        ...(existing ?? ({} as Habit)),
        cadence,
        anchor: anchor ?? (cadence === 'weekly' ? 1 : 0),
        anchorWeek: cadence === 'monthly' ? anchorWeek : null,
        targetCount,
      });

  const canSave = name.trim().length > 0;
  const groupName = groups.find((g) => g.id === groupId)?.name;
  // What the collapsed "More options" row says is set, so nothing is hidden silently.
  const moreSummary = [
    template ? templateTitle(template) : 'Plain note',
    groupName ?? 'No group',
    note.trim() ? 'Note' : null,
    kind === 'time' && cadence === 'daily' && weekendGoal > 0 ? 'Weekend goal' : null,
    kind === 'time' && cadence === 'daily' && vacationGoal > 0 ? 'Vacation goal' : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="habit-editor">
      <header className="habit-editor-head">
        <h1 className="page-title">{existing ? 'Edit habit' : 'New habit'}</h1>
        <button
          type="button"
          className="btn-accent"
          onClick={onSave}
          disabled={!canSave}
          aria-disabled={pending !== null || confirmingDelete || undefined}
          title={canSave ? undefined : 'Give the habit a name first'}
        >
          {pending === 'save' ? 'Saving…' : 'Save habit'}
        </button>
      </header>
      {failed === 'save' && <p className="habit-editor-error" role="alert">Could not save this habit. Your changes are still here; try again.</p>}

      <fieldset className="habit-editor-panel" aria-label="Basics" disabled={fieldsLocked}>
        <label className="text-sm font-bold" htmlFor="habit-name">Habit name</label>
        <div className="habit-editor-name-row">
          <button
            type="button"
            className="habit-editor-icon-toggle"
            aria-expanded={iconOpen}
            aria-controls="habit-editor-icons"
            aria-label={`Change icon, currently ${icon}`}
            onClick={() => setIconOpen((open) => !open)}
          >
            <HabitIcon name={icon} size={22} />
          </button>
          <input
            className="input flex-1"
            id="habit-name"
            placeholder="e.g. Read 20 pages"
            autoFocus={!id}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Enter saves from the name field, the fastest path for a simple habit.
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onSave(); }
            }}
          />
        </div>
        {iconOpen && (
          <div id="habit-editor-icons" className="habit-editor-icon-grid" role="group" aria-label="Icon">
            {HABIT_ICON_NAMES.map((n) => {
              const Icon = HABIT_ICONS[n];
              return (
                <button
                  key={n}
                  type="button"
                  aria-label={n}
                  aria-pressed={icon === n}
                  title={n}
                  onClick={() => setIcon(n)}
                  className="habit-editor-icon"
                >
                  <Icon size={18} strokeWidth={2} />
                </button>
              );
            })}
          </div>
        )}

        <fieldset className="habit-editor-fieldset">
          <legend className="label habit-editor-legend">Type</legend>
          <div className="habit-editor-segments">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-pressed={kind === k.id}
                onClick={() => setKind(k.id)}
                className={`chip justify-center px-3 py-1.5 ${kind === k.id ? 'chip-active' : ''}`}
              >
                {k.label}
              </button>
            ))}
          </div>
          <p className="habit-editor-hint">{KINDS.find((k) => k.id === kind)?.hint}</p>
        </fieldset>

        <fieldset className="habit-editor-fieldset">
          <legend className="label habit-editor-legend">How often</legend>
          <div className="habit-editor-segments">
            {CADENCES.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={cadence === c.id}
                onClick={() => {
                  if (kind === 'abstain') return;
                  setCadence(c.id);
                  if (c.id === 'daily') { setAnchor(null); setTargetCount(1); }
                }}
                className={`chip justify-center px-3 py-1.5 ${cadence === c.id ? 'chip-active' : ''}`}
                disabled={kind === 'abstain' && c.id !== 'daily'}
              >
                {c.label}
              </button>
            ))}
          </div>
          <p className="habit-editor-hint">
            {kind === 'abstain' ? 'Avoid habits are tracked daily.' : cadence === 'daily'
              ? 'Counts a streak of consecutive days.'
              : `Counts a streak of consecutive ${cadence === 'weekly' ? 'weeks' : 'months'}. The day below is when it surfaces — logging it any time in the ${cadence === 'weekly' ? 'week' : 'month'} still counts.`}
          </p>
        </fieldset>

        {cadence !== 'daily' && (
          <div className="habit-editor-subpanel">
            <fieldset className="habit-editor-fieldset">
              <legend className="label habit-editor-legend">Shows up on</legend>
              {cadence === 'monthly' && (
                <div className="habit-editor-segments habit-editor-segments--five">
                  {WEEKS.map((w) => (
                    <button
                      key={w.value}
                      type="button"
                      aria-pressed={anchorWeek === w.value}
                      onClick={() => setAnchorWeek(w.value)}
                      className={`chip px-2 py-1.5 ${anchorWeek === w.value ? 'chip-active' : ''}`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="habit-editor-segments habit-editor-segments--seven">
                {WEEKDAYS.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={anchor === i}
                    onClick={() => setAnchor(i)}
                    className={`chip px-2 py-1.5 ${anchor === i ? 'chip-active' : ''}`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <p className="habit-editor-hint">
                {cadence === 'monthly' && anchor === null
                  ? `Currently the ${ordinal(existing?.anchor ?? 1)} of the month — pick a weekday to anchor it properly.`
                  : anchorSummary ?? ''}
              </p>
            </fieldset>
            <div className="grid gap-2">
              <Stepper label="Times per period" value={targetCount} onChange={setTargetCount} min={1} max={7} step={1} />
              <p className="habit-editor-hint">
                {targetCount > 1
                  ? `${targetCount}× per ${cadence === 'weekly' ? 'week' : 'month'} to keep the streak.`
                  : `Once per ${cadence === 'weekly' ? 'week' : 'month'}.`}
              </p>
            </div>
          </div>
        )}
      </fieldset>

      {kind === 'time' && (
        <fieldset className="habit-editor-panel" aria-label="Goal" disabled={fieldsLocked}>
          <div className="grid gap-2">
            <Stepper label={cadence === 'daily' ? 'Daily goal' : 'Minutes per log'} value={goal} onChange={setGoal} min={0} max={600} suffix="min" presets={MINUTE_PRESETS} />
            <p className="habit-editor-hint">
              {cadence === 'daily' ? (goal > 0 ? `Your goal is ${goal} minutes a day. Shorter logs add up.` : 'No daily goal')
                : goal > 0 ? `Each log of at least ${goal} minutes counts once.` : 'Every log counts once.'}
            </p>
          </div>
        </fieldset>
      )}

      <section>
        <button
          type="button"
          className="habit-editor-disclosure"
          aria-expanded={moreOpen}
          aria-controls="habit-editor-more"
          aria-disabled={pending !== null}
          onClick={() => { if (!actionInFlight.current) setMoreOpen((open) => !open); }}
        >
          <span className="min-w-0">
            <span className="habit-editor-disclosure-title">More options</span>
            <span className="habit-editor-disclosure-summary">{moreSummary}</span>
          </span>
          <ChevronDown size={18} className="habit-editor-disclosure-chevron" aria-hidden />
        </button>

        {moreOpen && (
          <fieldset id="habit-editor-more" className="habit-editor-panel mt-3" aria-label="More options" disabled={fieldsLocked}>
            <fieldset className="habit-editor-fieldset">
              <legend className="label habit-editor-legend">Note</legend>
              <input
                className="input"
                aria-label="Note"
                placeholder="e.g. in French"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </fieldset>

            <fieldset className="habit-editor-fieldset">
              <legend className="label habit-editor-legend">Entry form</legend>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={template === null}
                  onClick={() => setTemplate(null)}
                  className={`chip px-3 py-1.5 ${template === null ? 'chip-active' : ''}`}
                >
                  Plain note
                </button>
                {TEMPLATE_IDS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={template === t}
                    onClick={() => setTemplate(t)}
                    className={`chip px-3 py-1.5 ${template === t ? 'chip-active' : ''}`}
                  >
                    {templateTitle(t)}
                  </button>
                ))}
              </div>
              <p className="habit-editor-hint">
                {template ? 'Logging this habit opens its structured questions.' : 'Logging asks only for minutes and an optional note.'}
              </p>
            </fieldset>

            <fieldset className="habit-editor-fieldset">
              <legend className="label habit-editor-legend">Group</legend>
              <div className="flex gap-2">
                <select className="input min-w-0 flex-1" aria-label="Group" value={groupId ?? ''} disabled={pending === 'group'} onChange={(e) => setGroupId(e.target.value || null)}>
                  <option value="">No group</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
                <button type="button" className="btn-outline shrink-0 px-3" onClick={newGroup}
                  aria-disabled={pending !== null || confirmingDelete}
                  aria-label={pending === 'group' ? 'Creating group…' : 'New group'}
                >
                  {pending === 'group' ? 'Creating…' : <Plus size={16} aria-hidden />}
                </button>
              </div>
              {failed === 'group' && <p className="habit-editor-error" role="alert">Could not create the group. Try again.</p>}
            </fieldset>

            {kind === 'time' && cadence === 'daily' && (
              <>
                <div className="grid gap-2 border-t border-ink-600/60 pt-4">
                  <Stepper label="Weekend goal" value={weekendGoal} onChange={setWeekendGoal} min={0} max={600} suffix="min" presets={MINUTE_PRESETS} />
                  <p className="habit-editor-hint">{weekendGoal > 0 ? `${weekendGoal} min on Sat/Sun` : 'Weekends use the daily goal'}</p>
                </div>
                <div className="grid gap-2 border-t border-ink-600/60 pt-4">
                  <Stepper label="Vacation goal" value={vacationGoal} onChange={setVacationGoal} min={0} max={600} suffix="min" presets={MINUTE_PRESETS} />
                  <p className="habit-editor-hint">
                    {vacationGoal > 0
                      ? `${vacationGoal} min on vacation days`
                      : 'Vacation days off — nothing required, and the streak survives'}
                  </p>
                </div>
              </>
            )}
          </fieldset>
        )}
      </section>

      {existing && (
        <section className="habit-editor-danger" aria-label="Delete habit" onKeyDown={(event) => {
          if (event.key === 'Escape' && confirmingDelete && !actionInFlight.current) {
            event.preventDefault();
            event.stopPropagation();
            toggleDelete();
          }
        }}>
          {confirmingDelete && <p id="habit-editor-delete-warning" className="habit-editor-hint">Permanently delete this habit? This cannot be undone.</p>}
          {failed === 'delete' && <p className="habit-editor-error" role="alert">Could not delete this habit. Try again.</p>}
          <div className="habit-editor-danger-actions">
            <button type="button" ref={deleteToggle} className={`btn-outline${confirmingDelete ? '' : ' habit-editor-delete'}`}
              onClick={toggleDelete} aria-disabled={pending !== null}
              aria-describedby={confirmingDelete ? 'habit-editor-delete-warning' : undefined}
            >
              {confirmingDelete ? 'Cancel' : 'Delete'}
            </button>
            {confirmingDelete && (
              <button type="button" className="btn-outline habit-editor-delete" onClick={onDelete}
                aria-disabled={pending !== null} aria-describedby="habit-editor-delete-warning"
              >
                {pending === 'delete' ? 'Deleting…' : 'Delete habit'}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
