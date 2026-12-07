import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useAction, useInbox, useSearchPeople } from '../../../hooks/data';
import { useApp } from '../../../providers/AppProvider';
import { PersonRow } from '../../../components/People';
import {
  Button,
  Empty,
  ErrorBox,
  Field,
  Page,
  T,
  confirm,
  go,
  replace,
  useTask,
} from '../../../components/ui';
export default function GroupDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useApp();
  const inbox = useInbox();
  const chat = inbox.data?.find((c) => c.id === id);
  const action = useAction();
  const { run, busy } = useTask();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const people = useSearchPeople(query);
  const mutate = (p_action: string, p_user?: string) =>
    void run(async () => {
      await action.mutateAsync({
        name: 'group_action',
        p_conversation: id,
        p_action,
        p_user: p_user ?? null,
        p_name: name,
      });
      if (p_action === 'leave') replace('/inbox');
    });
  return (
    <Page title="Inside this loop." back scroll>
      {inbox.error && <ErrorBox error={inbox.error} />}
      {!chat ? (
        <Empty title="Conversation unavailable" message="You may no longer be a member." />
      ) : (
        <>
          <T size={22} weight="700">
            {chat.kind === 'group' ? chat.name : 'Conversation details'}
          </T>
          <Button
            title={chat.membership.muted ? 'Unmute notifications' : 'Mute notifications'}
            secondary
            onPress={() => mutate(chat.membership.muted ? 'unmute' : 'mute')}
          />
          <T weight="700">Members</T>
          {chat.members.map(
            (member) =>
              member.profile && (
                <View key={member.user_id}>
                  <PersonRow
                    profile={member.profile}
                    onPress={() => go(`/user/${member.user_id}`)}
                    right={
                      <T muted size={11}>
                        {member.state === 'pending' ? 'Invited' : member.role}
                      </T>
                    }
                  />
                  {chat.kind === 'group' &&
                    chat.membership.role === 'admin' &&
                    member.user_id !== session?.user.id && (
                      <Button
                        title={`Remove @${member.profile.username}`}
                        secondary
                        compact
                        onPress={() =>
                          confirm(
                            'Remove member?',
                            'They will lose access to this conversation and its attachments.',
                            () => mutate('remove', member.user_id),
                          )
                        }
                      />
                    )}
                </View>
              ),
          )}
          {chat.kind === 'group' && chat.membership.role === 'admin' && (
            <>
              <Field
                label="Rename group"
                placeholder={chat.name}
                value={name}
                onChangeText={setName}
                maxLength={80}
              />
              <Button
                title="Save name"
                secondary
                disabled={!name.trim() || busy}
                onPress={() => mutate('rename')}
              />
              <Field
                label="Invite someone"
                value={query}
                onChangeText={setQuery}
                placeholder="Search a username"
              />
              {people.data
                ?.filter((person) => !chat.members.some((m) => m.user_id === person.id))
                .map((person) => (
                  <PersonRow
                    key={person.id}
                    profile={person}
                    onPress={() => mutate('add', person.id)}
                    right={<T>Invite</T>}
                  />
                ))}
            </>
          )}
          {chat.kind === 'group' && (
            <Button
              title="Leave group"
              danger
              onPress={() =>
                confirm(
                  'Leave this group?',
                  'You will lose access. An admin can invite you again.',
                  () => mutate('leave'),
                )
              }
            />
          )}
          <T muted size={12}>
            Sent means stored by the server. Delivered means a recipient client acknowledged the
            message. Read means they opened the conversation. Group counts show acknowledgements
            from the recipients present when the message was sent.
          </T>
        </>
      )}
    </Page>
  );
}
