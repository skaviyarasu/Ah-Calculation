import React, { useState } from 'react';
import { adminUsers } from '../lib/supabase';

const MIN_PASSWORD = 8;

// Shown before the role list has loaded (KAN-234: the real list comes from role_catalog via roleOptions).
const FALLBACK_ROLES = [
  { role: 'operator', label: 'Operator' },
  { role: 'creator', label: 'Creator' },
  { role: 'verifier', label: 'Verifier' },
];

/**
 * KAN-234: roleOptions = every role in role_catalog except Administrator (assigned in User Management) and
 * Standard User, so a role added later (Marketing, Sales, Production team, ...) can be picked here too.
 */
export default function UserRegistration({ onUserCreated, roleOptions }) {
  const choices = roleOptions?.length ? roleOptions : FALLBACK_ROLES;
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    fullName: '',
    initialRole: 'user' // Default role
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Clear errors when user types
    if (error) setError('');
    if (success) setSuccess('');
  };

  const validateForm = () => {
    if (!formData.email.trim()) {
      setError('Email is required');
      return false;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      setError('Please enter a valid email address');
      return false;
    }

    if (!formData.password) {
      setError('Password is required');
      return false;
    }

    if (formData.password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters long`);
      return false;
    }

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      return false;
    }

    if (!formData.fullName.trim()) {
      setError('Full name is required');
      return false;
    }

    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!validateForm()) {
      return;
    }

    setSubmitting(true);
    try {
      // Created on the server by the admin-create-user function (admins only); the admin stays signed in.
      const roles = formData.initialRole
        .split(',')
        .map((r) => r.trim())
        .filter((r) => r && r !== 'user');
      const created = await adminUsers.create({
        email: formData.email.trim(),
        password: formData.password,
        fullName: formData.fullName.trim(),
        roles,
      });

      setSuccess(
        `User created: ${created.email}\n` +
          (created.roles?.length ? `Roles: ${created.roles.join(', ')}\n` : '') +
          (created.failedRoles?.length ? `Could not assign: ${created.failedRoles.join(', ')} (assign them in User Management)\n` : '') +
          'They can sign in now with the password you set.'
      );

      // Reset form
      setFormData({
        email: '',
        password: '',
        confirmPassword: '',
        fullName: '',
        initialRole: 'user'
      });

      // Notify parent component
      if (onUserCreated) {
        onUserCreated();
      }
    } catch (error) {
      console.error('Registration error:', error);
      setError(error.message || 'Failed to register user. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-lg p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-4">Register New User</h2>
      <p className="text-gray-600 mb-6">
        Accounts are created by administrators only; public sign-up is switched off. The user can sign in straight away with the password you set.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Full Name */}
        <div>
          <label htmlFor="fullName" className="block text-sm font-medium text-gray-700 mb-2">
            Full Name <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            id="fullName"
            name="fullName"
            value={formData.fullName}
            onChange={handleChange}
            required
            className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Enter user's full name"
          />
        </div>

        {/* Email */}
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
            Email Address <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            id="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            required
            className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="user@example.com"
          />
        </div>

        {/* Password */}
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
            Password <span className="text-red-500">*</span>
          </label>
          <input
            type="password"
            id="password"
            name="password"
            value={formData.password}
            onChange={handleChange}
            required
            minLength={MIN_PASSWORD}
            className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder={`Minimum ${MIN_PASSWORD} characters`}
          />
          <p className="text-xs text-gray-500 mt-1">Password must be at least {MIN_PASSWORD} characters long</p>
        </div>

        {/* Confirm Password */}
        <div>
          <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-2">
            Confirm Password <span className="text-red-500">*</span>
          </label>
          <input
            type="password"
            id="confirmPassword"
            name="confirmPassword"
            value={formData.confirmPassword}
            onChange={handleChange}
            required
            minLength={MIN_PASSWORD}
            className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Re-enter password"
          />
        </div>

        {/* Initial Role */}
        <div>
          <label htmlFor="initialRole" className="block text-sm font-medium text-gray-700 mb-2">
            Initial Role (Optional)
          </label>
          <select
            id="initialRole"
            name="initialRole"
            value={formData.initialRole}
            onChange={handleChange}
            className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="user">Standard User (No specific role)</option>
            {choices.map((c) => (
              <option key={c.role} value={c.role}>
                {c.label}
              </option>
            ))}
            {choices.some((c) => c.role === 'creator') && choices.some((c) => c.role === 'verifier') && (
              <option value="creator,verifier">Creator + Verifier (Combined)</option>
            )}
          </select>
          <p className="text-xs text-gray-500 mt-1">
            You can assign or modify roles later from the User Management tab. Roles can be combined.
          </p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-md p-3">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        {/* Success Message */}
        {success && (
          <div className="bg-green-50 border border-green-200 rounded-md p-3">
            <p className="text-sm text-green-800 whitespace-pre-line">{success}</p>
          </div>
        )}

        {/* Submit Button */}
        <div className="flex gap-2 pt-4">
          <button
            type="submit"
            disabled={submitting}
            className={`px-6 py-2 rounded-md font-medium transition-colors ${
              submitting
                ? 'bg-gray-400 text-gray-200 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {submitting ? 'Registering...' : 'Register User'}
          </button>
          <button
            type="button"
            onClick={() => {
              setFormData({
                email: '',
                password: '',
                confirmPassword: '',
                fullName: '',
                initialRole: 'user'
              });
              setError('');
              setSuccess('');
            }}
            className="px-6 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-md transition-colors"
          >
            Clear Form
          </button>
        </div>
      </form>

      {/* Info Box */}
      <div className="mt-6 bg-blue-50 border border-blue-200 rounded-md p-4">
        <h3 className="text-sm font-semibold text-blue-800 mb-2">📝 Registration Notes:</h3>
        <ul className="text-xs text-blue-700 space-y-1 list-disc list-inside">
          <li>Only administrators can create accounts; there is no public sign-up</li>
          <li>The account is ready to use at once; give the user their password in person</li>
          <li>The initial role is assigned automatically (you can change it later); the admin role is assigned in User Management</li>
          <li>Password requirements: minimum {MIN_PASSWORD} characters</li>
        </ul>
      </div>
    </div>
  );
}

