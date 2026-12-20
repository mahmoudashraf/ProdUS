'use client';

import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { postJson } from '../api';

import {
  isGitHubRepositoryUrl,
  repositoriesPath,
  type RepositoryConnection,
  type ReviewRepository,
} from './reviewModel';

export default function RepositoryDialog({
  productId,
  privateRepositories,
  refresh,
  onClose,
  onConnected,
}: {
  productId: string;
  privateRepositories: string[];
  refresh: ReviewRepository | null;
  onClose: () => void;
  onConnected: (repository: ReviewRepository) => void;
}) {
  const [url, setUrl] = useState(refresh ? 'https://github.com/' + refresh.name : '');
  const [branch, setBranch] = useState(refresh?.branch ?? '');
  const [privateName, setPrivateName] = useState(refresh?.privateRepositoryId ? refresh.name : '');
  const [authorized, setAuthorized] = useState(false);
  const connect = useMutation({
    mutationFn: (body: RepositoryConnection) =>
      postJson<ReviewRepository, RepositoryConnection>(repositoriesPath, body),
    onSuccess: onConnected,
    retry: false,
  });
  const validUrl = privateName ? privateRepositories.some(item =>
    item.toLowerCase() === privateName.toLowerCase()) : isGitHubRepositoryUrl(url.trim());
  const canSubmit = validUrl && authorized && !connect.isPending;

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={() => !connect.isPending && onClose()}
      aria-labelledby="repository-dialog-title"
    >
      <Box
        component="form"
        onSubmit={event => {
          event.preventDefault();
          if (!canSubmit) return;
          connect.mutate({
            productId,
            url: privateName ? 'https://github.com/' + privateName : url.trim(),
            ...(privateName ? { privateAccess: true as const } : {}),
            ...(branch.trim() ? { branch: branch.trim() } : {}),
            authorized: true,
          });
        }}
      >
        <DialogTitle id="repository-dialog-title">
          {refresh ? 'Refresh GitHub commit' : 'Connect a GitHub repository'}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} pt={0.5} sx={{ overflowWrap: 'anywhere' }}>
            {refresh ? (
              <Typography>
                Get the latest commit on <strong>{branch}</strong> in {refresh.name}.
              </Typography>
            ) : (
              <>
                {!!privateRepositories.length && (
                  <TextField
                    select
                    label="Repository access"
                    size="small"
                    disabled={connect.isPending}
                    value={privateName || 'public'}
                    onChange={event => {
                      setPrivateName(event.target.value === 'public' ? '' : event.target.value);
                      setAuthorized(false);
                      setBranch('');
                    }}
                  >
                    <MenuItem value="public">Public GitHub URL</MenuItem>
                    {privateRepositories.map(name => (
                      <MenuItem key={name} value={name} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                        Private · {name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
                {!privateName && <TextField
                  label="Public GitHub URL"
                  type="url"
                  placeholder="https://github.com/owner/project"
                  error={!!url && !validUrl}
                  helperText={url && !validUrl ? 'Use https://github.com/owner/project' : undefined}
                  autoFocus
                  required
                  size="small"
                  disabled={connect.isPending}
                  value={url}
                  onChange={event => {
                    setUrl(event.target.value);
                    setAuthorized(false);
                  }}
                />}
                <TextField
                  label="Branch (optional)"
                  placeholder="Default branch"
                  size="small"
                  disabled={connect.isPending}
                  value={branch}
                  onChange={event => {
                    setBranch(event.target.value);
                    setAuthorized(false);
                  }}
                />
              </>
            )}
            <Typography variant="body2" color="text.secondary">
              ProdUS saves the latest GitHub commit. No scan or AI review starts here.
            </Typography>
            <FormControlLabel
              control={
                <Checkbox
                  checked={authorized}
                  disabled={connect.isPending}
                  onChange={event => setAuthorized(event.target.checked)}
                />
              }
              label={`I have permission to connect this ${privateName ? 'private' : 'public'} GitHub repository to ProdUS.`}
            />
            {privateName && !validUrl && <Alert severity="info">Renew private GitHub access before refreshing.</Alert>}
            {connect.isError && (
              <Alert severity="warning">
                Couldn&apos;t get the latest GitHub commit. {privateName
                  ? 'Check the GitHub App still has access and the branch exists.'
                  : 'Check that the repository is public and the branch exists, then try again.'}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={connect.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={!canSubmit}>
            {connect.isPending ? 'Connecting…' : refresh ? 'Refresh' : 'Connect'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
