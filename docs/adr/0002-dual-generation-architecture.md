# ADR 0002: Dual generation representations

The structured `SiteDocument` remains the default, streamed generation path.
Agentic generation is a separate revisioned static project for requests that
need multiple pages or agent-authored layout. A chat may retain both artifacts;
neither representation is converted into the other implicitly.

Agentic projects are promoted only after validation from a staging directory.
The browser renders them in an isolated iframe. Generated scripts are rejected;
the only executable code in a preview is the controlled preview runtime.
