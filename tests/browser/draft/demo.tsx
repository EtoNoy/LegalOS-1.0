import "@/styles.css";
import { createRoot } from "react-dom/client";
import { WritingDesk } from "@/components/legalos/drafting";
const id = crypto.randomUUID();
const content = Array.from({ length: 900 }, (_, i) => ({
  type: "paragraph",
  content: [
    {
      type: "text",
      text: "Paragraph " + (i + 1) + " of a synthetic letter to the client about instructions.",
    },
  ],
}));
createRoot(document.querySelector("#app")).render(
  <div className="workspace">
    <aside className="firm-sidebar" />
    <main className="main-workspace">
      <header className="utility-header">Workspace</header>
      <div className="page-content">
        <div className="draft-home">
          <section>
            <div className="draft-matter">Test matter</div>
            <WritingDesk
              scope={{ firmId: id, matterId: id }}
              initial={{ id, title: "Advice", revision: 1, body: { type: "doc", content } }}
              destination="test"
              close={() => {}}
            />
          </section>
        </div>
      </div>
    </main>
  </div>,
);
