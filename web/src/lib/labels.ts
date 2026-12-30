export const statusLabels: Record<string, string> = {
  SKIPPED: '已跳过', PREPARED: '已准备', INCOMPLETE: '未完成', PASS: '通过', LGTM: '认可',
  BLOCKED: '已阻塞', CANCELLED: '已取消', 'Changes requested': '要求修改', FINDINGS: '有发现',
  QUOTA_EXHAUSTED: '配额耗尽', RATE_LIMIT: '触发限流', AUTH_FAILED: '鉴权失败', INVALID_API_KEY: 'API Key 无效',
  CLI_UNAVAILABLE: 'CLI 不可用', MODEL_UNAVAILABLE: '模型不可用', PROVIDER_UNAVAILABLE: '提供商不可用',
  NETWORK_ERROR: '网络错误', TIMEOUT: '超时', INVALID_RESULT: '结果无效', CONFIG_CHANGED: '配置已变更',
  CLI_FAILED: 'CLI 执行失败', EMPTY_RESULT: '结果为空', PREFLIGHT_REJECTED: '前置检查被拒绝',
  INVALID_RESULT_OR_EVIDENCE: '结果或证据无效',
  REVIEW_REQUIRED: '需要审核', OWNER_REQUIRED: '需要负责人授权', HIGH_RISK_OPEN: '高风险未关闭', VERIFIER_REQUIRED: '需要验证者',
  candidate: '候选', confirmed: '已确认', false_positive: '误报', fixed: '已修复', verified: '已验证', unresolved: '未解决',
  P0: 'P0 致命', P1: 'P1 严重', P2: 'P2 一般', P3: 'P3 轻微',
};

export function zh(value: string | null | undefined): string {
  if (value == null) return '';
  return statusLabels[value] ?? value;
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  return isNaN(d.getTime()) ? value : d.toLocaleString('zh-CN', { hour12: false });
}

export function statusTone(value: string | null | undefined): 'default' | 'secondary' | 'destructive' | 'outline' {
  switch (value) {
    case 'FINDINGS': case 'TIMEOUT': case 'CLI_FAILED': case 'INCOMPLETE': case 'BLOCKED':
      return 'destructive';
    case 'PASS': case 'LGTM': case 'PREPARED':
      return 'default';
    case null: case undefined: case '':
      return 'outline';
    default:
      return 'secondary';
  }
}
