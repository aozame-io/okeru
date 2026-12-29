export default function Page() {
  return <h1>{process.env.OLD ? 'old' : 'new'}</h1>;
}
