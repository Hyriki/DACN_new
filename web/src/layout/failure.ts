import type { RunDetail } from '../api/types';

export interface Failure { title: string; message: string; hint?: string }

const AUTH = /HTTP 401|Invalid Authentication|Missing required environment/;
const AUTH_HINT = 'Cấu hình LLM trong .env (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL) chưa dùng được: thiếu biến hoặc key bị provider từ chối. Sửa .env rồi tạo run mới.';

/**
 * Why a run stopped without finishing: the failed step's blocking finding or, for a crash, the
 * Error line of its log. Null for a run that is fine.
 */
export function failureOf(detail: RunDetail): Failure | null {
  if (detail.state !== 'failed' && detail.state !== 'interrupted') return null;
  // A crash (uncaught error) never writes status: failed, so the run reads as interrupted; its log says why.
  const logError = detail.log.split('\n').reverse().find((l) => /^\s*(Error|\w+Error):/.test(l))?.trim();
  if (detail.state === 'interrupted' && !logError) {
    return {
      title: 'Run bị dừng giữa chừng',
      message: 'Process run-case không còn chạy (bị dừng, hoặc server khởi động lại).',
      hint: 'Tạo run mới để chạy lại.',
    };
  }
  const failed = detail.summary?.rows.find((r) => !r.ok);
  const blocking = detail.findings.flatMap((g) => g.findings).find((f) => f.severity === 'blocking');
  const message = blocking ? `${blocking.ruleId}: ${blocking.message}` : logError ?? 'Không rõ lỗi; xem console.log của run.';
  return {
    title: failed ? `Run dừng ở bước ${failed.step}` : 'Run dừng trước khi ghi kết quả',
    message,
    ...(AUTH.test(message) ? { hint: AUTH_HINT } : {}),
  };
}
