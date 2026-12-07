import { Empty, Page, replace } from '../components/ui';
export default function NotFound() {
  return (
    <Page>
      <Empty
        title="A little off the path."
        message="This link doesn’t lead to a screen in your loop."
        action="Go home"
        onAction={() => replace('/')}
      />
    </Page>
  );
}
