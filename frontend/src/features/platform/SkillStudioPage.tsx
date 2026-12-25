'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { useRecords } from './admin/data';
import { SkillStudio, type Library, type Edit, type Check } from './admin/SkillStudio';
import { Heading, Load } from './admin/UI';
import { postJson } from './api';

const path = '/admin/review-skills';

export default function SkillStudioPage() {
  const client = useQueryClient();
  const { user } = useAuth();
  const query = useRecords<Library>('review-skills', path);
  const [revision, reload] = useState(0);
  const save = async (action: string, edit: Edit) => {
    const result = await postJson<Library | Check, Edit>(path + '/' + action, edit);
    if ('entries' in result) {
      await client.cancelQueries({ queryKey: ['review-skills'] });
      client.setQueryData(['review-skills', 'admin', user?.id], result);
      void client.invalidateQueries({ queryKey: ['review-options'] });
    }
    return result;
  };

  return (
    <>
      <Heading title="Skill Studio" sub="Repository reviews" />
      <Load sources={{ skills: query }}>
        {query.data && !query.error && (
          <SkillStudio
            key={user?.id + ':' + revision}
            library={query.data}
            submit={save}
            reload={async () => {
              const response = await query.refetch();
              if (response.data) reload(n => n + 1);
            }}
          />
        )}
      </Load>
    </>
  );
}
