import { IntegrityError } from "../storage/types";

// Only deliberately written product messages may cross the UI boundary.
// Parser errors can include field names and file contents; never render them.
export class UserMessageError extends Error {}

export function userMessage(error: unknown, fallback: string): string {
  if (error instanceof UserMessageError) return error.message;
  if (error instanceof IntegrityError) {
    if (error.message.includes("词表已变化"))
      return "词表已更新，请关闭编辑框后重新打开，核对最新内容。";
    if (error.message.includes("另一页面"))
      return "练习已在另一个页面更新，请刷新后继续。";
    if (error.message.includes("分片"))
      return "备份文件不完整或已损坏，请选择同一次下载的全部文件。";
    if (error.message.includes("相同 ID") || error.message.includes("冲突"))
      return "文件内容与已有记录不一致，已取消操作。";
    return "文件内容不完整或无法识别，请重新选择备份。";
  }
  return fallback;
}
