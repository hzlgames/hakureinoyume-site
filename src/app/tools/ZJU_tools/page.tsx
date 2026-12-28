import { ToolGroup } from "../_components";
import { toolGroups } from "../catalog";

export default function ZjuToolsPage() {
  return (
    <>
      <div className="directory-grid">
        {toolGroups.map((group) => (
          <ToolGroup key={group.label} title={group.label} href={group.href} tools={group.tools} />
        ))}
      </div>
      <p className="zju-upstream-credit">
        感谢开源项目{" "}
        <a href="https://github.com/5dbwat4/ZJU-live-better" target="_blank" rel="noopener noreferrer">
          5dbwat4 / ZJU-live-better
        </a>
      </p>
    </>
  );
}
