import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useSearchPeople } from '../../hooks/data';
import { useApp, queryClient } from '../../providers/AppProvider';
import { rpc } from '../../lib/supabase';
import { PersonRow } from '../../components/People';
import { Button, Empty, ErrorBox, Field, Page, T, replace, useTask } from '../../components/ui';
export default function NewChat() {
  const { session, colors } = useApp();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(false);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const people = useSearchPeople(query);
  const { run, busy } = useTask();
  const open = async (id?: string) => {
    const cid = await rpc<string>(
      id ? 'start_direct' : 'create_group',
      id ? { p_user: id } : { p_name: name, p_users: selected },
    );
    await queryClient.invalidateQueries({ queryKey: ['inbox'] });
    replace(`/chat/${cid}`);
  };
  return (
    <Page title="Say hello." back>
      <View style={{ padding: 22, paddingTop: 0, gap: 14 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            compact
            title="Direct message"
            secondary={group}
            onPress={() => setGroup(false)}
          />
          <Button
            compact
            title="Create a group"
            secondary={!group}
            onPress={() => setGroup(true)}
          />
        </View>
        {group && (
          <Field
            label="Group name"
            value={name}
            onChangeText={setName}
            maxLength={80}
            placeholder="The weekend people"
          />
        )}
        <Field
          placeholder="Search a username or name"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        {group && (
          <>
            <T muted size={12}>
              {selected.length} people selected. Invitations respect their message settings.
            </T>
            <Button
              title="Create group"
              disabled={!name.trim() || !selected.length}
              loading={busy}
              onPress={() => void run(() => open())}
            />
          </>
        )}
      </View>
      {people.error && <ErrorBox error={people.error} />}
      <ScrollView>
        {people.data
          ?.filter((p) => p.id !== session?.user.id)
          .map((person) => (
            <PersonRow
              key={person.id}
              profile={person}
              onPress={() => {
                if (group)
                  setSelected(
                    selected.includes(person.id)
                      ? selected.filter((id) => id !== person.id)
                      : [...selected, person.id],
                  );
                else void run(() => open(person.id));
              }}
              right={selected.includes(person.id) ? <Check color={colors.primary} /> : undefined}
            />
          ))}
        {!query && (
          <Empty
            title="Find a familiar face."
            message="Search for someone to start a conversation."
          />
        )}
      </ScrollView>
    </Page>
  );
}
