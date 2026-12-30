import { useLoaderData } from 'react-router';

export const loader = () => ({ title: 'news' });

export default function News() {
  return <h1>{useLoaderData<typeof loader>().title}</h1>;
}
