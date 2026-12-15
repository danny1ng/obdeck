import { useTranslation } from 'react-i18next';
import { useSessionStore } from '../session/session-store';
import { useReading } from './use-reading';
import { alternatorVerdict, coolantVerdict, type Verdict } from './verdict';

const MARKS: Record<Verdict['kind'] | 'outdated', string> = {
  ok: 'rounded-full bg-ok',
  info: 'rounded-full bg-dim',
  warn: 'rotate-45 bg-warn',
  bad: 'bg-bad',
  outdated: 'rounded-full border-2 border-dim',
};

/** A worded rating. The shape differs per kind, so color never carries meaning alone. */
function VerdictLabel({
  verdict,
  outdated,
}: {
  verdict: Verdict | undefined;
  outdated: boolean;
}) {
  const { t } = useTranslation();
  if (!verdict) return null;
  return (
    <p className="flex w-max max-w-[22ch] items-center gap-2.5 lg:text-xl">
      <span
        aria-hidden="true"
        className={`size-3 shrink-0 ${MARKS[outdated ? 'outdated' : verdict.kind]}`}
      />
      {t(`verdict.${outdated ? 'outdated' : verdict.label}`)}
    </p>
  );
}

export function CoolantLabel() {
  const { value, outdated } = useReading('coolant');
  const verdict = value === undefined ? undefined : coolantVerdict(value);
  return <VerdictLabel verdict={verdict} outdated={outdated} />;
}

export function AlternatorLabel() {
  const session = useSessionStore((state) => state.session);
  const { outdated } = useReading('voltage');
  return <VerdictLabel verdict={alternatorVerdict(session)} outdated={outdated} />;
}
