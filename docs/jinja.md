# tpl-engine/jinja: what PAL reads in Jinja templates

The Jinja plugin reads a Python source's templates, so a page, what it pulls in and what it asks
the server for are facts PAL lists. It is on, with no line in pal.toml, for a Python source whose
project depends on jinja2 or Flask (requirements.txt, pyproject.toml, setup.py, setup.cfg or
Pipfile); templates = ["jinja"] in a [[sources]] table turns it on there, templates = [] off.

RIGHT   pal-cli context app/templates/page.html   what renders it, what it pulls in, its requests
WRONG   reading the templates by hand to find which route a form posts to

Recognised, from what is written only:

- templates: the source's .html, .jinja, .jinja2 and .j2 files that no language plugin reads.
- pulls: {% extends "x" %}, {% include "x" %}, {% import "x" as y %} and {% from "x" import y %},
  each with its line; a name built at run time ({% include page %}) is counted, not followed.
- requests: <form action="/x" method="post"> (no method: GET), <a href="/x">, and fetch("/x", {
  method: "POST" }) in a script or an attribute, each with its line and the {% if %} conditions
  written around it (an else says "else of if ..."), printed as written, never evaluated. A
  {{ value }} or ${value} that is a whole path segment stands for one segment; a path that starts
  with a value, mixes text and a value in a segment, or is a variable is counted as built at run
  time, with its place. Links to another site, anchors and stylesheets ask nothing of this app.
  A whole value {{ url_for('name', ...) }} with a literal name requests the route of that name (the
  framework's name of the entry); url_for(variable) is built at run time. A path that starts with
  one {{ value }} or ${value}, then nothing, a query or a path from /, keeps that value as written
  (base_url in {{ base_url }}/x): what a bridge declared in pal-bridges.toml is matched against.
- loads: <script src="/x.js"> and <link rel="stylesheet" href="/x.css"> by a literal path of the
  app's own, also handed to one call ({{ asset_url('/static/js/site.js') }}, said "through asset_url");
  an outside address (https://..., //cdn...) is no load. What the loaded file does is not read.
- renders in Python: templates.TemplateResponse("x.html", ...) (the name first, after request, or
  name=), Flask's render_template("x.html", ...) and env.get_template("x.html").render(...); a
  string path or a name handed to the template in the call ("form_action": "/login",
  "form_action": form_action) is a request from the render's place when it is a literal path, a
  name bound once to one, or a parameter whose literal default no call passes.
- roots: Jinja2Templates(directory="..."), FileSystemLoader("...") and Flask(template_folder=...)
  with a literal folder; with none written, a folder named templates.

Not followed: a template object kept and rendered later (template.render(...) on a variable), a
name or path assembled from variables, macros as symbols, {% call %} blocks, JavaScript in separate
.js files (the language plugin's), and markers (a pal-intent: comment in a template is not read).
