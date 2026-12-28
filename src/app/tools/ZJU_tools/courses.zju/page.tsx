import { ToolGroup, ToolHeading } from "../../_components";
import { courseTools, courses } from "../../catalog";

export default function CoursesZjuIndexPage() {
  return (
    <main className="page-shell tools-page tools-index">
      <ToolHeading title={courses.label} parent="zju" />
      <ToolGroup title="课程助手" tools={courseTools} />
    </main>
  );
}
