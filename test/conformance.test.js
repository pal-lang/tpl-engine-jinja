import { templateConformance } from "@pal-lang/sdk/testing";
import spec from "../index.js";

templateConformance(spec, { sources: new URL("../conformance/", import.meta.url), extension: ".html", hosts: { python: ".py" } });
