import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, Search, UserCheck, UserX } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import ConfirmDialog from '../components/common/ConfirmDialog';
import UserModal from '../components/users/UserModal';
import ResetPasswordModal from '../components/users/ResetPasswordModal';
import { readErrors } from '../components/users/userForm';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../utils/roles';
import Select from '../components/common/Select';

const PAGE_SIZE = 20;

const ROLE_BADGE = {
  ADMIN: 'bg-purple-100 text-purple-800',
  COORDINATOR: 'bg-amber-100 text-amber-800',
  TEACHER: 'bg-emerald-100 text-emerald-800',
  STUDENT: 'bg-blue-100 text-blue-800',
};

const EMPTY_FILTERS = { search: '', role: '', is_active: '' };

const IconButton = ({ icon: IconComponent, label, color, ...props }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    className={`p-2 rounded-lg transition-colors ${color} disabled:opacity-30 disabled:cursor-not-allowed`}
    {...props}
  >
    {IconComponent && <IconComponent className="w-4 h-4" />}
  </button>
);

const UsersPage = () => {
  const { user: me } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState({ type: null, account: null });

  const closeDialog = useCallback(() => setDialog({ type: null, account: null }), []);
  const reload = () => setReloadKey((key) => key + 1);

  useEffect(() => {
    // `stale` drops a slow answer to an earlier search.
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/accounts/users/', {
          params: {
            page,
            page_size: PAGE_SIZE,
            search: filters.search || undefined,
            role: filters.role || undefined,
            is_active: filters.is_active || undefined,
          },
        });
        if (stale) return;
        setAccounts(data.results);
        setCount(data.count);
        setFailed(false);
      } catch {
        if (!stale) setFailed(true);
      } finally {
        if (!stale) setLoading(false);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [filters, page, reloadKey]);

  const setFilter = ({ target: { name, value } }) => {
    setFilters((previous) => ({ ...previous, [name]: value }));
    setPage(1);
  };

  const setActive = async (account, isActive) => {
    try {
      await api.patch(`/accounts/users/${account.id}/`, { is_active: isActive });
      toast.success(`"${account.username}" ${isActive ? 'activated' : 'deactivated'}`);
      reload();
    } catch (error) {
      toast.error(Object.values(readErrors(error)).join(' '));
    }
  };

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Users &amp; Roles</h1>
          <p className="text-gray-600 mt-1">Create logins, choose what each person can do, and reset passwords</p>
        </div>
        <button
          onClick={() => setDialog({ type: 'edit', account: null })}
          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md"
        >
          <Plus className="w-5 h-5" />
          Add User
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4 border border-gray-100">
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 text-sm">
          {Object.entries(ROLE_LABELS).map(([role, label]) => (
            <div key={role}>
              <dt className="inline font-medium text-gray-900">{label}: </dt>
              <dd className="inline text-gray-600">{ROLE_DESCRIPTIONS[role]}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4 border border-gray-100 grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input
            name="search"
            type="search"
            aria-label="Search users"
            placeholder="Search by login ID, name, email or phone..."
            value={filters.search}
            onChange={setFilter}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <Select
          name="role"
          aria-label="Filter by role"
          value={filters.role}
          onChange={setFilter}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Roles</option>
          {Object.entries(ROLE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
        <Select
          name="is_active"
          aria-label="Filter by status"
          value={filters.is_active}
          onChange={setFilter}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">Any status</option>
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
        </Select>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['User', 'Login ID', 'Role', 'Status'].map((heading) => (
                  <th key={heading} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {heading}
                  </th>
                ))}
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {accounts.map((account) => {
                const isSelf = account.id === me?.id;
                const isProtected = account.is_superuser && !me?.is_superuser;
                return (
                  <tr key={account.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">
                        {account.full_name}
                        {isSelf && <span className="ml-2 text-xs text-gray-500">(you)</span>}
                      </div>
                      <div className="text-sm text-gray-500">{account.email}</div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm font-mono text-gray-900">{account.username}</td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className={`px-2 py-1 text-xs font-medium rounded-full ${ROLE_BADGE[account.role]}`}>
                        {ROLE_LABELS[account.role]}
                      </span>
                      {account.is_superuser && <div className="mt-1 text-xs text-gray-500">Main administrator</div>}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-1 text-xs font-medium rounded-full ${
                          account.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'
                        }`}
                      >
                        {account.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <IconButton
                          icon={Pencil}
                          label="Edit details and role"
                          color="text-amber-600 hover:bg-amber-50"
                          disabled={isProtected}
                          onClick={() => setDialog({ type: 'edit', account })}
                        />
                        <IconButton
                          icon={KeyRound}
                          label="Reset password"
                          color="text-blue-600 hover:bg-blue-50"
                          disabled={isProtected}
                          onClick={() => setDialog({ type: 'password', account })}
                        />
                        {account.is_active ? (
                          <IconButton
                            icon={UserX}
                            label={isSelf ? 'You cannot deactivate yourself' : 'Deactivate'}
                            color="text-red-600 hover:bg-red-50"
                            disabled={isProtected || isSelf}
                            onClick={() => setDialog({ type: 'deactivate', account })}
                          />
                        ) : (
                          <IconButton
                            icon={UserCheck}
                            label="Activate"
                            color="text-green-600 hover:bg-green-50"
                            disabled={isProtected}
                            onClick={() => setActive(account, true)}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {accounts.length === 0 && (
                <tr>
                  <td colSpan="5" className="px-6 py-12 text-center text-gray-500">
                    {loading && 'Loading users…'}
                    {!loading && (failed ? 'Could not load users. Please refresh the page.' : 'No users match your search.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {count > 0 && (
          <div className="bg-gray-50 px-6 py-4 flex items-center justify-between border-t border-gray-200">
            <div className="text-sm text-gray-700">
              Showing {(page - 1) * PAGE_SIZE + 1} - {Math.min(page * PAGE_SIZE, count)} of {count} users
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setPage(page - 1)}
                disabled={page === 1}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                onClick={() => setPage(page + 1)}
                disabled={page >= totalPages}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {dialog.type === 'edit' && (
        <UserModal
          account={dialog.account}
          isSelf={dialog.account?.id === me?.id}
          onClose={closeDialog}
          onSuccess={() => {
            closeDialog();
            reload();
          }}
        />
      )}
      {dialog.type === 'password' && (
        <ResetPasswordModal
          account={dialog.account}
          isSelf={dialog.account.id === me?.id}
          onClose={closeDialog}
        />
      )}
      <ConfirmDialog
        isOpen={dialog.type === 'deactivate'}
        onClose={closeDialog}
        onConfirm={() => setActive(dialog.account, false)}
        title="Deactivate User"
        message={`"${dialog.account?.username}" will be signed out and cannot sign in until you activate them again. Their records are kept.`}
        confirmText="Deactivate"
        type="warning"
      />
    </div>
  );
};

export default UsersPage;
