import { handleSmsStatus } from '../_lib/smsCore.ts';
import type { ApiRequest, ApiResponse } from '../_lib/smsCore.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleSmsStatus(req, res);
}
