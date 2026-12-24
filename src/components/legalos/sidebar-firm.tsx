import { useFirm } from "./firm-context";

export function SidebarFirm() {
  const { firm, firms, switchFirm } = useFirm();
  return (
    <div className="firm-switch">
      {firms.length > 1 ? (
        <select
          className="select-field"
          aria-label="Current firm"
          value={firm?.id}
          onChange={(event) => switchFirm(event.target.value)}
        >
          {firms.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      ) : (
        <span className="sidebar-firm-name">{firm?.name ?? "No firm selected"}</span>
      )}
    </div>
  );
}
