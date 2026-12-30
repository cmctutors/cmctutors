import { handleNotifyApplication } from '../_lib/smsCore.ts';
import type { ApiRequest, ApiResponse } from '../_lib/smsCore.ts';

export default function handler(req: ApiRequest, res: ApiResponse) {
  return handleNotifyApplication(req, res);
}
