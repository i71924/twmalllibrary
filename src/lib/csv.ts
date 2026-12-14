// 前端用：把表格資料下載成 CSV（Excel 直接開，加 BOM 避免中文亂碼）。
// 每份檔案最後附上出處與資料日期（引用授權要求註明出處）。
export function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][], asOf: string) {
  const cell = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [header, ...rows].map((r) => r.map(cell).join(','));
  lines.push('', cell(`資料來源：台灣商場一站查 ${location.origin}${location.pathname}（資料日期 ${asOf}）`));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${filename}_${asOf}.csv`;
  document.body.append(a);
  a.click();
  setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
}
