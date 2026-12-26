import { z } from "zod";

export const tokenFormat = /^[!-~]{32,}$/;
export const revisionFormat = z.iso.datetime({ offset: true });
export const maxBytes = 2 * 1024 * 1024;
export const sizeError = "数据超过 2 MiB，请先导出本地备份再精简记录。";
