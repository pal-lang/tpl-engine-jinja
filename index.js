/** The Jinja template-engine plugin (tpl-engine contract 1): templates read by `scan.js`, renders found by Python queries. */
import { readFileSync } from "node:fs";
import { scan } from "./scan.js";

const topic = readFileSync(new URL("./docs/jinja.md", import.meta.url), "utf8");

export default {
  extensions: [".html", ".jinja", ".jinja2", ".j2"],
  scan,
  /** Starlette's and FastAPI's `TemplateResponse`, Flask's `render_template`, Jinja's `get_template(...).render`; the loaders' folders. */
  queries: { python: new URL("./queries/python.scm", import.meta.url) },
  /** Flask's own folder, when the code names none. */
  defaultRoots: ["templates"],
  /** A source whose project depends on Jinja, directly or through Flask. */
  detectUse(files, source) {
    const project = source.split("/").slice(0, -1).join("/") || ".";
    const named = (path) => /(^|[\s"'\[,])(jinja2|flask)\b/i.test(files.read(path) ?? "");
    return ["requirements.txt", "pyproject.toml", "setup.py", "setup.cfg", "Pipfile"].some((name) => named(`${source}/${name}`) || named(project === "." ? name : `${project}/${name}`) || named(name));
  },
  topic,
};
