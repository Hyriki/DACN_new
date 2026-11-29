import { Check as CheckMark, cx, FindingList, Sheet, Spinner } from '../../ui';
import type { Check } from './useCandidate';

const PASSED = [
  'Đúng schema của structured BA requirements',
  'Không có ID hay actor trùng',
  'Metric priorities và priority của constraint hợp lệ',
];
const LINE = 'm-0 px-3.5 py-3 text-ink-2';

interface InputCheckProps {
  /** False before any input is chosen. */
  chosen: boolean;
  /** Step 0's verdict; null while it is being checked. */
  check: Check | null;
}

/** What step 0 (code only, no LLM) says about the candidate input. */
export function InputCheck({ chosen, check }: InputCheckProps) {
  return (
    <Sheet strip={['Kiểm tra bằng code', check ? `${check.findings.length} finding` : '…']}>
      {!chosen ? <p className={LINE}>Chọn một input để kiểm tra.</p>
        : !check ? <p className={cx(LINE, 'flex items-center gap-2')}><Spinner />Đang kiểm tra…</p>
        : check.findings.length === 0 ? (
          <ul className="m-0 grid list-none gap-[7px] px-3.5 pb-3 pt-2.5">
            {PASSED.map((text) => <li key={text} className="flex items-center gap-2.5"><CheckMark on label="đạt" />{text}</li>)}
          </ul>
        ) : (
          <>
            <p className={cx('m-0 px-3.5 py-2 font-semibold', check.ok ? 'text-ink' : 'text-bad')}>
              {check.ok ? 'Chạy được, nhưng có finding cần xem.' : 'Chưa chạy được: có finding blocking.'}
            </p>
            <FindingList findings={check.findings} />
          </>
        )}
    </Sheet>
  );
}
