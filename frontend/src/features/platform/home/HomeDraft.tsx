import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
} from '@mui/material';
import { IconDots, IconTrash, IconNotes } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { deleteJson } from '../api';
import { PROJECT_START_PLAN_HREF } from '../projectStartPlanLinks';
import { projectStartPlanTitle } from '../projectStartPlanModel';
import type { ProductizationCart } from '../types';

import css from './home.module.css';
import { Heading, MainAction, Row } from './HomeElements';

export function HomeDraft({ draft, lead = false }: { draft: ProductizationCart; lead?: boolean }) {
  const client = useQueryClient();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteJson('/productization-cart/current'),
    retry: false,
    onSuccess: async () => {
      client.setQueryData(['productization-cart'], null);
      await client.invalidateQueries({ queryKey: ['productization-cart'] });
      setConfirm(false);
    },
  });
  const product = draft.productProfile;
  const href = product
    ? '/products/' + product.id + '?tab=services&view=plan'
    : PROJECT_START_PLAN_HREF;
  const title = projectStartPlanTitle(draft.title, product?.name);
  const name = title === 'Planning' ? 'Draft work plan' : title;
  const services = draft.serviceItems.length;
  const people = draft.talentItems.length;
  const details = [
    product?.name && !name.includes(product.name) ? product.name : null,
    draft.businessGoal,
    services ? services + (services === 1 ? ' service' : ' services') : null,
    people ? people + (people === 1 ? ' person or team' : ' people or teams') : null,
    !product ? 'Not linked to a product' : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={css.draft}>
      {lead ? (
        <div>
          <Heading label="Saved draft" title={name}>
            {details}
          </Heading>
          <div className={css.commands}>
            <MainAction href={href}>Review draft plan</MainAction>
          </div>
        </div>
      ) : (
        <Row
          label="Review draft plan"
          title={name}
          detail={
            <>
              {details}
              <span className={css.review}>Review draft plan</span>
            </>
          }
          href={href}
          icon={IconNotes}
        />
      )}
      <IconButton
        aria-label="Draft options"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={e => setAnchor(e.currentTarget)}
      >
        <IconDots size={20} />
      </IconButton>
      <Menu open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)}>
        <MenuItem
          onClick={() => {
            remove.reset();
            setAnchor(null);
            setConfirm(true);
          }}
          sx={{ gap: 1, color: 'error.main' }}
        >
          <IconTrash size={18} />
          Delete draft
        </MenuItem>
      </Menu>
      <Dialog
        open={confirm}
        onClose={() => {
          if (!remove.isPending) setConfirm(false);
        }}
        fullWidth
        maxWidth="xs"
        aria-labelledby="delete-draft"
      >
        <DialogTitle id="delete-draft">Delete draft plan?</DialogTitle>
        <DialogContent sx={{ overflowWrap: 'anywhere' }}>
          This removes the selections in <strong>{name}</strong>. Your products, findings and
          workspaces stay unchanged.
          {remove.isError && (
            <Alert severity="error" sx={{ mt: 2 }}>
              Could not confirm deletion. Check your draft before trying again.
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button autoFocus disabled={remove.isPending} onClick={() => setConfirm(false)}>
            Keep draft
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? 'Deleting...' : 'Delete draft'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
