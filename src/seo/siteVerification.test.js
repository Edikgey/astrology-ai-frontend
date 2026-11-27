/**
 * @jest-environment jsdom
 */
import fs from "fs";
import path from "path";

// Коды подтверждения сайта для Google Search Console и Яндекс Вебмастера.
// Поисковик периодически перепроверяет код — удалять строки нельзя, иначе подтверждение слетит.
const html = fs.readFileSync(path.resolve(__dirname, "../../public/index.html"), "utf8");
const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));

const CODES = [
  '<meta name="google-site-verification" content="oiaChYAiCwjVWU4uOSnQWNVNe8mk-bkkmekiSMcFAiM" />',
  '<meta name="yandex-verification" content="148391d4b6526db1" />',
];

describe("public/index.html: коды подтверждения сайта", () => {
  test.each(CODES)("в <head> ровно один раз: %s", (line) => {
    expect(head.split(line).length - 1).toBe(1);
  });
});
