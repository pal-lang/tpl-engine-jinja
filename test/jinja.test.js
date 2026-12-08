import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildMapping, loadWorkspace, templateFacts } from "@pal-lang/cli";
import plugin from "../index.js";
import { scan } from "../scan.js";

async function facts(t, files) {
  const root = mkdtempSync(join(tmpdir(), "pal-jinja-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith("/")) { mkdirSync(join(root, path), { recursive: true }); continue; }
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const workspace = await loadWorkspace(root);
  assert.deepEqual(workspace.diagnostics, []);
  return { workspace, facts: templateFacts(buildMapping(workspace)) };
}

const SOURCE = '[[sources]]\nalias = "web"\npal = "pal"\npath = "web"\nlanguages = ["python"]\n';

test("Flask: render_template names a template under the folder Flask uses when the code writes none", async (t) => {
  const { workspace, facts: found } = await facts(t, {
    "pal.toml": SOURCE,
    "requirements.txt": "Flask==3.0\n",
    "pal/": "",
    "web/__init__.py": "",
    "web/app.py": "from flask import Flask, render_template\n\napp = Flask(__name__)\n\n\ndef index():\n    return render_template(\"index.html\", next_url=\"/done\")\n",
    "web/templates/index.html": "{% extends \"layout.html\" %}\n",
    "web/templates/layout.html": "<html></html>\n",
  });
  assert.deepEqual(workspace.templates.get("web").map((engine) => engine.id), ["jinja"]);
  assert.deepEqual(found.renders.map((one) => [one.file, one.line, one.in, one.name, one.template, one.handed.map((link) => link.path)]), [
    ["web/app.py", 7, "index", "index.html", "web/templates/index.html", ["/done"]],
  ]);
  assert.deepEqual(found.templates.map((one) => [one.path, one.pulls.map((pull) => pull.template)]), [["web/templates/index.html", ["web/templates/layout.html"]], ["web/templates/layout.html", []]]);
});

test("Starlette and Jinja: TemplateResponse after the request or by name=, get_template(...).render, and the loader's folder", async (t) => {
  const { facts: found } = await facts(t, {
    "pal.toml": SOURCE,
    "requirements.txt": "starlette\njinja2\n",
    "pal/": "",
    "web/__init__.py": "",
    "web/views.py": [
      "from jinja2 import Environment, FileSystemLoader", "from starlette.templating import Jinja2Templates", "",
      "templates = Jinja2Templates(directory=\"web/pages\")", "env = Environment(loader=FileSystemLoader(\"web/pages\"))", "", "",
      "def a(request):", "    return templates.TemplateResponse(request, \"a.html\", {})", "", "",
      "def b(request):", "    return templates.TemplateResponse(name=\"b.html\", context={})", "", "",
      "def c():", "    return env.get_template(\"a.html\").render()", "", "",
      "def d(request, page):", "    return templates.TemplateResponse(f\"{page}.html\", {})", "",
    ].join("\n"),
    "web/pages/a.html": "<p>a</p>\n",
    "web/pages/b.html": "<p>b</p>\n",
  });
  assert.deepEqual(found.roots.map((one) => one.dir), ["web/pages", "web/pages"]);
  assert.deepEqual(found.renders.map((one) => [one.in, one.name, one.template, one.text]), [
    ["a", "a.html", "web/pages/a.html", "\"a.html\""],
    ["b", "b.html", "web/pages/b.html", "\"b.html\""],
    ["c", "a.html", "web/pages/a.html", "\"a.html\""],
    ["d", null, null, "f\"{page}.html\""],
  ]);
});

test("detectUse: on for a project that depends on jinja2 or Flask, off otherwise; a project's templates line decides when written", async (t) => {
  const files = (found) => ({ read: (path) => found[path] ?? null });
  assert.equal(plugin.detectUse(files({ "requirements.txt": "jinja2==3.1\n" }), "app"), true);
  assert.equal(plugin.detectUse(files({ "pyproject.toml": '[project]\ndependencies = ["flask>=3"]\n' }), "app"), true);
  assert.equal(plugin.detectUse(files({ "requirements.txt": "fastapi\n" }), "app"), false);
  const { workspace } = await facts(t, { "pal.toml": `${SOURCE}templates = []\n`, "requirements.txt": "jinja2\n", "pal/": "", "web/__init__.py": "" });
  assert.equal(workspace.templates, undefined);
});

test("scan: a condition's else and elif say which if they belong to; a for's else is no condition; raw and comments are not read", () => {
  const text = [
    "{# <a href=\"/commented\"> #}",
    "{% raw %}<a href=\"/raw\">{% endraw %}",
    "{% if a %}<a href=\"/one\">{% elif b %}<a href=\"/two\">{% else %}<a href=\"/three\">{% endif %}",
    "{% for x in xs %}{% else %}<a href=\"/empty\">{% endfor %}",
    "<a :href=\"url\">bound</a> <a href=\"mailto:x@y\">mail</a>",
    "{% call button.link(\"primary\", href=\"/macro\") %}{% endcall %}",
    "<button onclick=\"fetch('/attr', {method: verb})\">x</button>",
  ].join("\n");
  const { requests } = scan("x.html", text);
  assert.deepEqual(requests.map((one) => [one.path, one.method, one.conditions.map((c) => c.text)]), [
    ["/one", "GET", ["if a"]],
    ["/two", "GET", ["elif b (after if a)"]],
    ["/three", "GET", ["else of if a"]],
    ["/empty", "GET", []],
    ["/macro", "GET", []],
    ["/attr", null, []],
  ]);
});

test("loads: a script or a stylesheet by a literal path of the app, also handed to one call; an outside address is none", () => {
  const text = [
    '<link rel="stylesheet" href="/static/site.css">', '<link rel="preconnect" href="https://fonts.example.com">',
    '<script src="/static/js/csrf.js"></script>', "<script defer src=\"{{ asset_url('/static/js/app.js') }}\"></script>",
    '<script src="https://cdn.example.com/lib.js"></script>', '<script src="{{ base }}/x.js"></script>',
    '{% if admin %}<script src="/static/js/admin.js"></script>{% endif %}', "",
  ].join("\n");
  const { loads } = scan("x.html", text);
  assert.deepEqual(loads.map((one) => [one.kind, one.path, one.line, one.through ?? null, one.conditions.map((c) => c.text)]), [
    ["style", "/static/site.css", 1, null, []],
    ["script", "/static/js/csrf.js", 3, null, []],
    ["script", "/static/js/app.js", 4, "asset_url", []],
    ["script", "/static/js/admin.js", 7, null, ["if admin"]],
  ]);
});
