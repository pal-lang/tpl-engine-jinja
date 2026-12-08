# @pal-lang/tpl-engine-jinja

The PAL template-engine plugin for Jinja. It reads a Python source's templates: what each one
pulls in (`extends`, `include`, `import`, `from … import`), the requests its HTML makes (a form's
action, a link, a script's `fetch`) with the `{% if %}` conditions around them, and the Python
calls that render a template by name (`TemplateResponse`, `render_template`,
`get_template(...).render`).

Preinstalled with `pal-cli`, and on for a Python source whose project depends on `jinja2` or
Flask, with no line in `pal.toml`; `templates = ["jinja"]` in a `[[sources]]` table turns it on
there, `templates = []` turns it off. `pal-cli docs tpl-engine/jinja` lists what is recognised
and what is not followed.

The package is plain JavaScript: `scan.js` reads one template from its text alone (it masks the
Jinja syntax and hands the HTML to `@pal-lang/sdk/html`, the reader every HTML template engine shares),
and `queries/python.scm` holds the tree-sitter queries for the host code (tpl-engine contract 1).
