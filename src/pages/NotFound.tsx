import { PageHead, useTitle } from "../ui/bits";

export function NotFound({ what, id }: { what?: string; id?: string }) {
  useTitle("Page not found");
  return (
    <div className="page page-narrow">
      <PageHead
        title="This page does not exist"
        lead={what && id ? <>There is no {what} called <code>{id}</code>.</> : "The address does not match any page in PREMA."}
      />
      <div className="btn-group">
        <a className="btn btn-primary" href="#/">Go to the home page</a>
        <a className="btn" href="#/learn">See all lessons</a>
        {id ? <a className="btn btn-ghost" href={`#/search?q=${encodeURIComponent(id)}`}>Search for "{id}"</a> : null}
      </div>
    </div>
  );
}
