import { handleSmsStatus } from '../_lib/smsCore.ts';
import type { ApiRequest, ApiResponse } from '../_lib/smsCore.ts';

export default function handler(req: ApiRequest, res: ApiResponse) {
  handleSmsStatus(req, res);
}
