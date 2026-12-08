; Jinja renders and loaders in Python, as tree-sitter queries (tpl-engine contract 1). Fixed captures: @render on a call
; that renders a template, @render.name on the argument naming it, @render.path on a string handed to it (core keeps
; those that are paths), @root on a loader, @root.dir on its literal folder. Underscored captures only filter.

; Starlette / FastAPI: templates.TemplateResponse("page.html", {...}), the name first or after the request, or name=.
((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list . [(string) (identifier) (attribute) (call) (binary_operator) (conditional_expression)] @render.name)) @render
 (#eq? @_method "TemplateResponse")
 (#not-eq? @render.name "request"))
((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list . (identifier) @_request . [(string) (identifier) (attribute) (call) (binary_operator) (conditional_expression)] @render.name)) @render
 (#eq? @_method "TemplateResponse")
 (#eq? @_request "request"))
((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list (keyword_argument name: (identifier) @_key value: (_) @render.name))) @render
 (#eq? @_method "TemplateResponse")
 (#eq? @_key "name"))

; Flask: render_template("page.html", ...), also flask.render_template.
((call
   function: [(identifier) (attribute attribute: (identifier))] @_function
   arguments: (argument_list . (_) @render.name)) @render
 (#match? @_function "(^|[.])render_template$"))

; Jinja: env.get_template("page.html").render(...).
((call
   function: (attribute
     object: (call
       function: (attribute attribute: (identifier) @_get)
       arguments: (argument_list . (_) @render.name))
     attribute: (identifier) @_render)) @render
 (#eq? @_get "get_template")
 (#eq? @_render "render"))

; What a render hands the template: a string value or a plain name in its dict or keyword arguments (core keeps the
; paths: a literal, a name bound once to one, or a parameter whose default is one).
((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list (dictionary (pair value: [(string) (identifier)] @render.path)))) @render
 (#eq? @_method "TemplateResponse"))
((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list (keyword_argument value: [(string) (identifier)] @render.path))) @render
 (#eq? @_method "TemplateResponse"))
((call
   function: [(identifier) (attribute attribute: (identifier))] @_function
   arguments: (argument_list (keyword_argument value: [(string) (identifier)] @render.path))) @render
 (#match? @_function "(^|[.])render_template$"))

; Loaders: Jinja2Templates(directory="app/templates"), FileSystemLoader("templates"), Flask(..., template_folder="web").
((call
   function: [(identifier) (attribute attribute: (identifier))] @_class
   arguments: (argument_list (keyword_argument name: (identifier) @_key value: (string) @root.dir))) @root
 (#match? @_class "(^|[.])(Jinja2Templates|FileSystemLoader)$")
 (#any-of? @_key "directory" "searchpath"))
((call
   function: [(identifier) (attribute attribute: (identifier))] @_class
   arguments: (argument_list . (string) @root.dir)) @root
 (#match? @_class "(^|[.])(Jinja2Templates|FileSystemLoader)$"))
((call
   function: [(identifier) (attribute attribute: (identifier))] @_class
   arguments: (argument_list (keyword_argument name: (identifier) @_key value: (string) @root.dir))) @root
 (#match? @_class "(^|[.])(Flask|Blueprint)$")
 (#eq? @_key "template_folder"))
