export default function ComingSoon({ title }: { title: string }) {
  return (
    <div className="panel solo">
      <h1>{title}</h1>
      <p className="muted">Coming soon.</p>
    </div>
  );
}
