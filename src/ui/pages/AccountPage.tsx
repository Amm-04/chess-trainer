import { EmptyState } from '../kit/EmptyState';

export default function AccountPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <h1 className="m-0 text-2xl font-semibold tracking-tight text-fg">Account</h1>
      <EmptyState
        title="No account analytics yet"
        body="Import and analyse your games, and your strengths and weaknesses across them will show up here."
      />
    </div>
  );
}
