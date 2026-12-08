from starlette.templating import Jinja2Templates

templates = Jinja2Templates(directory="web/templates")


def page(request):
    return templates.TemplateResponse("page.html", {"request": request, "form_action": "/items"})


def built(request, name):
    return templates.TemplateResponse(name + ".html", {"request": request})  # built at run time
