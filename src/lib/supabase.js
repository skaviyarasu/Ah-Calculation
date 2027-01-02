import { liveUrl } from './speech/stream.ts'
import { defaultWarranty, warrantyRates } from './priceCalculator/index.ts'
import { generalChecksFor } from './vehicleService/visitKind.ts'
import { createClient } from '@supabase/supabase-js'
import { BACKUP_PATH, BACKUP_PROJECT_HOST, createSupabaseRoute } from './supabaseRoute.ts'

// Supabase configuration
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Log the URL being used (for debugging)
if (typeof window !== 'undefined') {
  console.log('🔍 Supabase URL from env:', supabaseUrl)
  console.log('🔍 Expected URL: https://ccztkyejfkjamlutcjns.supabase.co')
  if (supabaseUrl && !supabaseUrl.includes('ccztkyejfkjamlutcjns')) {
    console.warn('⚠️ WARNING: Supabase URL does not match expected new URL!')
  }
}

// Validate environment variables
if (!supabaseUrl || !supabaseAnonKey) {
  console.error('❌ Missing Supabase environment variables!')
  console.error('Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment variables.')
  console.error('Current values:', { supabaseUrl: !!supabaseUrl, supabaseAnonKey: !!supabaseAnonKey })
}

// AGGRESSIVE cleanup of old auth state
// Supabase stores auth tokens in localStorage with the URL as part of the key
if (typeof window !== 'undefined' && supabaseUrl) {
  const currentUrl = supabaseUrl.replace(/https?:\/\//, '').replace(/\/$/, '')
  const oldUrlPattern = 'aswjfohpdtbordfpdfqk'
  
  console.log('🧹 Cleaning up old auth state...')
  console.log('🧹 Current URL pattern:', currentUrl)
  
  // Clear ALL Supabase-related keys that contain the old URL
  const storageKeys = Object.keys(localStorage)
  let clearedCount = 0
  storageKeys.forEach(key => {
    // Clear if it contains old URL
    if (key.includes(oldUrlPattern)) {
      localStorage.removeItem(key)
      console.log('🔄 Removed old URL key:', key)
      clearedCount++
    }
    // Also clear if it's Supabase auth but doesn't match current URL
    if (key.includes('supabase') && key.includes('supabase.co') && !key.includes(currentUrl)) {
      localStorage.removeItem(key)
      console.log('🔄 Removed mismatched auth key:', key)
      clearedCount++
    }
  })
  
  // Clear sessionStorage too
  const sessionKeys = Object.keys(sessionStorage)
  sessionKeys.forEach(key => {
    if (key.includes(oldUrlPattern) || (key.includes('supabase') && key.includes('supabase.co') && !key.includes(currentUrl))) {
      sessionStorage.removeItem(key)
      clearedCount++
    }
  })
  
  if (clearedCount > 0) {
    console.log(`✅ Cleared ${clearedCount} old auth keys`)
  } else {
    console.log('✅ No old auth keys found')
  }
}

// Backup route through the app's own address, for networks that block supabase.co (see supabaseRoute.ts).
// Deployed app only: the forwarding is in vercel.json.
const supabaseRoute =
  import.meta.env.PROD && typeof window !== 'undefined' && supabaseUrl && new URL(supabaseUrl).host === BACKUP_PROJECT_HOST
    ? createSupabaseRoute({ direct: supabaseUrl, backup: window.location.origin + BACKUP_PATH, fetch: (input, init) => fetch(input, init) })
    : null
if (supabaseRoute) {
  const recheck = () => {
    if (document.visibilityState === 'visible') supabaseRoute.recheck()
  }
  window.addEventListener('online', recheck)
  document.addEventListener('visibilitychange', recheck)
}

/** A Supabase file link (image, download) that opens on this network. Keep the original link in the database. */
export const reachableUrl = (url) => (supabaseRoute && url ? supabaseRoute.url(url) : url)

// Create Supabase client (will handle empty values gracefully)
// IMPORTANT: This client uses the URL from environment variables
// If you see old URL in requests, check:
// 1. .env.local file has correct VITE_SUPABASE_URL
// 2. Dev server was restarted after changing .env.local
// 3. Browser localStorage was cleared (done above)
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      // Force storage key to use current URL
      storageKey: supabaseUrl ? `sb-${supabaseUrl.replace(/https?:\/\//, '').replace(/\/$/, '').replace(/\./g, '-')}-auth-token` : 'sb-auth-token'
    },
    ...(supabaseRoute ? { global: { fetch: supabaseRoute.fetch } } : {}),
    realtime: {
      params: {
        eventsPerSecond: 10
      }
    }
  }
)

// Log the actual URL the client will use
if (typeof window !== 'undefined' && supabaseUrl) {
  console.log('✅ Supabase client created with URL:', supabaseUrl)
  // Verify the URL is correct
  if (supabaseUrl.includes('aswjfohpdtbordfpdfqk')) {
    console.error('❌ ERROR: Environment variable still has old URL!', supabaseUrl)
    console.error('❌ Please update .env.local and restart the dev server!')
  } else if (supabaseUrl.includes('ccztkyejfkjamlutcjns')) {
    console.log('✅ Correct URL detected:', supabaseUrl)
  }
}

// Database helper functions
export const db = {
  // Generate unique serial number (industry-standard format: AH-YYYYMMDD-XXXX)
  generateSerialNumber(sequenceNumber) {
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    const sequence = String(sequenceNumber).padStart(4, '0')
    return `AH-${year}${month}${day}-${sequence}`
  },

  // Battery Optimization Jobs table operations
  async createJob(jobData) {
    // Generate unique serial number if not provided
    if (!jobData.serial_number) {
      // Get user's existing jobs to determine next sequence number
      const existingJobs = await this.getUserJobs(jobData.user_id)
      // Count jobs created today for same-day sequence
      const today = new Date().toISOString().split('T')[0]
      const todayJobs = existingJobs.filter(job => {
        const jobDate = job.created_at ? new Date(job.created_at).toISOString().split('T')[0] : null
        return jobDate === today
      })
      const nextSequence = todayJobs.length + 1
      jobData.serial_number = this.generateSerialNumber(nextSequence)
    }
    
    const { data, error } = await supabase
      .from('battery_optimization_jobs')
      .insert([jobData])
      .select()
      .single()
    
    if (error) throw error
    return data
  },

  async getUserJobs(userId) {
    const { data, error } = await supabase
      .from('battery_optimization_jobs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    
    if (error) throw error
    return data
  },

  async updateJob(jobId, updates) {
    const { data, error } = await supabase
      .from('battery_optimization_jobs')
      .update(updates)
      .eq('id', jobId)
      .select()
      .single()
    
    if (error) throw error
    return data
  },

  async deleteJob(jobId) {
    // Delete cell capacities first (due to foreign key constraint) - for old format
    await supabase
      .from('battery_cell_capacities')
      .delete()
      .eq('optimization_job_id', jobId)

    // Then delete the optimization job (cell_data JSONB is automatically deleted with CASCADE)
    const { error } = await supabase
      .from('battery_optimization_jobs')
      .delete()
      .eq('id', jobId)
    
    if (error) throw error
    return true
  },

  // Battery Cell Capacities operations
  // OPTIMIZED: Store cell data as JSONB in jobs table instead of individual rows
  // This reduces database size from ~91 rows per job to 1 JSONB field
  async saveCellData(jobId, gridData) {
    // Convert grid to compact JSONB format
    // Format: { "grid": [{"row": 0, "cells": [{"ah": 100, "v": 3.2}, ...]}, ...] }
    // Cells array preserves parallel index positions (null for empty cells)
    const gridJson = {
      grid: gridData.map((row, seriesIndex) => {
        const cells = row.map((value) => {
          const cell = (value && typeof value === 'object') ? value : { ah: value }
          const capacity = Number.isFinite(cell?.ah) ? cell.ah : null
          const voltage = Number.isFinite(cell?.v) ? cell.v : null
          
          // Only include non-null values to save space
          if (capacity === null && voltage === null) return null
          
          const cellObj = {}
          if (capacity !== null) cellObj.ah = capacity
          if (voltage !== null) cellObj.v = voltage
          
          return cellObj
        })
        
        // Only include row if it has at least one cell with data
        const hasData = cells.some(cell => cell !== null)
        return hasData ? { row: seriesIndex, cells } : null
      }).filter(row => row !== null) // Remove empty rows
    }

    // Update the job with cell_data JSONB column
    const { error } = await supabase
      .from('battery_optimization_jobs')
      .update({ cell_data: gridJson })
      .eq('id', jobId)
    
    if (error) throw error
    
    return true
  },

  async getCellData(jobId) {
    // First try to get from optimized JSONB column
    const { data: jobData, error: jobError } = await supabase
      .from('battery_optimization_jobs')
      .select('cell_data, series_count, parallel_count')
      .eq('id', jobId)
      .single()
    
    if (jobError) throw jobError
    
    // If cell_data exists, use it (optimized format)
    if (jobData?.cell_data?.grid) {
      const S = jobData.series_count || 13
      const P = jobData.parallel_count || 7
      const grid = jobData.cell_data.grid
      
      // Create a map for quick lookup: row index -> cells array
      const rowMap = new Map()
      grid.forEach((rowData) => {
        rowMap.set(rowData.row, rowData.cells)
      })
      
      // Convert to old format for compatibility with existing code
      const cellDataArray = []
      for (let seriesIndex = 0; seriesIndex < S; seriesIndex++) {
        const cells = rowMap.get(seriesIndex) || []
        for (let parallelIndex = 0; parallelIndex < P; parallelIndex++) {
          const cell = cells[parallelIndex]
          if (cell && Number.isFinite(cell.ah)) {
            cellDataArray.push({
              optimization_job_id: jobId,
              series_index: seriesIndex,
              parallel_index: parallelIndex,
              capacity_mah: cell.ah,
              voltage: cell.v || null
            })
          }
        }
      }
      
      return cellDataArray
    }
    
    // Fallback to old table format (for backward compatibility)
    const { data, error } = await supabase
      .from('battery_cell_capacities')
      .select('*')
      .eq('optimization_job_id', jobId)
      .order('series_index', { ascending: true })
      .order('parallel_index', { ascending: true })
    
    if (error) throw error
    return data || []
  },

  // Workflow functions
  async submitJobForReview(jobId) {
    const { data, error } = await supabase
      .rpc('submit_job_for_review', { job_id: jobId })
    
    if (error) throw error
    return data
  },

  async verifyJob(jobId, status, notes = null) {
    const { data, error } = await supabase
      .rpc('verify_job', {
        job_id: jobId,
        verification_status: status,
        notes: notes
      })
    
    if (error) throw error
    return data
  },

  async requestModification(jobId, notes) {
    const { data, error } = await supabase
      .rpc('request_modification', {
        job_id: jobId,
        notes: notes
      })
    
    if (error) throw error
    return data
  },

  // Get all jobs for review (for verifiers)
  async getJobsForReview() {
    const { data, error } = await supabase
      .from('battery_optimization_jobs')
      .select('*')
      .in('status', ['pending_review', 'approved', 'rejected', 'needs_modification'])
      .order('created_at', { ascending: false })
    
    if (error) throw error
    return data
  }
}

// Authentication helper functions
// There is no self sign-up: accounts are created by administrators (see adminUsers below).
export const auth = {
  async signIn(email, password) {
    // Log the URL being used for login (for debugging)
    console.log('🔐 Attempting login with Supabase URL:', supabaseUrl)
    
    if (supabaseUrl && supabaseUrl.includes('aswjfohpdtbordfpdfqk')) {
      console.error('❌ ERROR: Login attempted with old URL!')
      throw new Error('Supabase URL is incorrect. Please check your .env.local file and restart the dev server.')
    }
    
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    })
    
    if (error) {
      // If error contains old URL, it means there's a cached refresh token
      if (error.message?.includes('aswjfohpdtbordfpdfqk') || error.message?.includes('ERR_NAME_NOT_RESOLVED')) {
        console.error('❌ Login error with old URL detected. Clearing all auth state...')
        // Clear all auth state
        if (typeof window !== 'undefined') {
          Object.keys(localStorage).forEach(key => {
            if (key.includes('supabase')) localStorage.removeItem(key)
          })
          Object.keys(sessionStorage).forEach(key => {
            if (key.includes('supabase')) sessionStorage.removeItem(key)
          })
        }
        await supabase.auth.signOut()
        throw new Error('Old Supabase URL detected. Please refresh the page and try again.')
      }
      throw error
    }
    return data
  },

  async signOut() {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    return true
  },

  async getCurrentUser() {
    const { data: { user } } = await supabase.auth.getUser()
    return user
  },

  async updateProfile(updates) {
    const { data, error } = await supabase.auth.updateUser({
      data: updates
    })
    
    if (error) throw error
    return data
  },

  // Listen to auth state changes
  onAuthStateChange(callback) {
    return supabase.auth.onAuthStateChange(callback)
  }
}

// Role-Based Access Control (RBAC) helper functions
export const rbac = {
  // Get user's role
  async getUserRole(userId) {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .order('role')
        .limit(1)
        .maybeSingle()
      
      if (error) {
        console.error('Error getting user role:', error)
        return 'user' // Default to 'user' role
      }
      
      return data?.role || 'user'
    } catch (error) {
      console.error('Exception getting user role:', error)
      return 'user'
    }
  },

  // Check if user has specific role
  async hasRole(userId, role) {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .eq('role', role)
        .maybeSingle()
      
      if (error) {
        console.error('Error checking role:', error)
        return false
      }
      
      return !!data
    } catch (error) {
      console.error('Exception checking role:', error)
      return false
    }
  },

  // Check if user is admin
  async isAdmin(userId) {
    const isAdmin = await this.hasRole(userId, 'admin')
    console.log(`Admin check for ${userId}:`, isAdmin)
    return isAdmin
  },

  // Check if user has permission
  /** KAN-168: Pack manufacturing (Job Optimizer) for roles given use_job_optimizer (admins always). */
  async canUseJobOptimizer() {
    const { data, error } = await supabase.rpc('current_user_has_any_permission', {
      check_permission: 'use_job_optimizer',
      check_resource: 'jobs'
    })
    if (error) {
      console.error('Error checking use_job_optimizer:', error)
      return false
    }
    return Boolean(data)
  },

  async hasPermission(userId, permission, resource = null) {
    const { data, error } = await supabase
      .rpc('user_has_permission', {
        check_user_id: userId,
        check_permission: permission,
        check_resource: resource
      })
    
    if (error) {
      console.error('Error checking permission:', error)
      return false
    }
    
    return data || false
  },

  // Get all role permissions and catalog metadata (admin only)
  async getAllRoles() {
    const [permissionsResponse, catalogResponse] = await Promise.all([
      supabase
        .from('role_permissions')
        .select('role, permission, resource, description')
        .order('role')
        .order('permission'),
      supabase
        .from('role_catalog')
        .select('role, label, description, created_at, created_by')
        .order('role')
    ])

    if (permissionsResponse.error) throw permissionsResponse.error
    if (catalogResponse.error) throw catalogResponse.error

    return {
      permissions: permissionsResponse.data || [],
      catalog: catalogResponse.data || []
    }
  },

  async createRole(role, label, description = null) {
    const payload = {
      role,
      label: label || role,
      description: description || null
    }

    const { data, error } = await supabase
      .from('role_catalog')
      .insert(payload)
      .select()
      .single()

    if (error) throw error
    return data
  },

  // Get all users with their roles (admin only)
  // This function now includes users from both user_roles table and battery_optimization_jobs table
  // to show all authenticated users, even if they don't have roles assigned yet
  async getAllUsersWithRoles() {
    const [{ data: rolesData, error: rolesError }, { data: jobsData, error: jobsError }, directoryResponse, { data: branchAssignments, error: branchError }] = await Promise.all([
      supabase
        .from('user_roles')
        .select(`
          id,
          user_id,
          role,
          assigned_by,
          created_at,
          updated_at
        `)
        .order('created_at', { ascending: false }),
      supabase
        .from('battery_optimization_jobs')
        .select('user_id, created_at')
        .order('created_at', { ascending: false }),
      supabase.rpc('admin_get_all_users'),
      supabase
        .from('user_branch_map')
        .select(`
          id,
          user_id,
          branch_id,
          is_primary,
          created_at,
          branches:branch_id (
            id,
            name,
            code,
            organization_id,
            organizations:organization_id (
              id,
              name,
              code
            )
          )
        `)
    ])

    if (rolesError) throw rolesError
    if (jobsError) throw jobsError
    if (branchError) throw branchError

    let directoryData = null
    if (directoryResponse?.error) {
      console.warn('admin_get_all_users RPC error:', directoryResponse.error.message)
    } else {
      directoryData = directoryResponse?.data || []
    }

    const allUserIds = new Set()

    // Users from roles table
    rolesData?.forEach(role => allUserIds.add(role.user_id))

    // Users who created jobs (might not have explicit roles yet)
    jobsData?.forEach(job => allUserIds.add(job.user_id))

    // Users from directory (auth.users)
    directoryData?.forEach(user => allUserIds.add(user.user_id))

    // Map roles to users
    const userRolesMap = new Map()
    rolesData?.forEach(role => {
      if (!userRolesMap.has(role.user_id)) {
        userRolesMap.set(role.user_id, [])
      }
      userRolesMap.get(role.user_id).push({
        id: role.id,
        user_id: role.user_id,
        role: role.role,
        assigned_by: role.assigned_by,
        created_at: role.created_at,
        updated_at: role.updated_at
      })
    })

    // Map directory info to users (email, full name, etc.)
    const userDirectoryMap = new Map()
    directoryData?.forEach(user => {
      userDirectoryMap.set(user.user_id, {
        email: user.email,
        full_name: user.full_name,
        last_sign_in_at: user.last_sign_in,
        created_at: user.created_at
      })
    })

    // Map branches to users
    const userBranchMap = new Map()
    branchAssignments?.forEach(entry => {
      if (!entry?.user_id) return
      if (!userBranchMap.has(entry.user_id)) {
        userBranchMap.set(entry.user_id, [])
      }

      const branchDetails = entry.branches || {}
      const orgDetails = branchDetails.organizations || {}

      userBranchMap.get(entry.user_id).push({
        id: entry.id,
        branch_id: branchDetails.id,
        branch_name: branchDetails.name,
        branch_code: branchDetails.code,
        organization_id: branchDetails.organization_id,
        organization_name: orgDetails.name,
        organization_code: orgDetails.code,
        is_primary: entry.is_primary,
        created_at: entry.created_at
      })
    })

    // Preserve directory ordering first, then any remaining IDs
    const orderedIds = []
    directoryData?.forEach(user => {
      if (allUserIds.has(user.user_id)) {
        orderedIds.push(user.user_id)
      }
    })
    const remainingIds = [...allUserIds].filter(id => !orderedIds.includes(id))
    const combinedIds = [...orderedIds, ...remainingIds]

    const result = combinedIds.map(userId => {
      const roleEntries = userRolesMap.get(userId) || []
      const roles = roleEntries.map(r => r.role).filter(Boolean)
      const info = userDirectoryMap.get(userId) || {}
      const branches = userBranchMap.get(userId) || []

      const assignedAt = roleEntries.reduce((earliest, entry) => {
        if (!entry?.created_at) return earliest
        if (!earliest) return entry.created_at
        return entry.created_at < earliest ? entry.created_at : earliest
      }, null)

      const primaryRole = roles.includes('admin')
        ? 'admin'
        : roles[0] || 'user'

      const primaryBranch = branches.find(branch => branch.is_primary) || null

      return {
        id: userId,
        roles,
        assignments: roleEntries,
        assigned_at: assignedAt,
        email: info.email || null,
        full_name: info.full_name || null,
        last_sign_in_at: info.last_sign_in_at || null,
        created_at: info.created_at || null,
        primary_role: primaryRole,
        has_roles: roles.length > 0,
        branches,
        primary_branch: primaryBranch
      }
    })

    return result
  },

  // Assign role to user (admin only)
  async assignRole(userId, role, assignedBy) {
    const { data, error } = await supabase
      .from('user_roles')
      .upsert({
        user_id: userId,
        role: role,
        assigned_by: assignedBy
      }, {
        onConflict: 'user_id,role'
      })
      .select()
      .single()
    
    if (error) throw error
    return data
  },

  // Remove role from user (admin only)
  async removeRole(userId, role) {
    const { error } = await supabase
      .from('user_roles')
      .delete()
      .eq('user_id', userId)
      .eq('role', role)
    
    if (error) throw error
    return true
  },

  // Get all permissions for a role
  async getRolePermissions(role) {
    const { data, error } = await supabase
      .from('role_permissions')
      .select('*')
      .eq('role', role)
      .order('permission')
    
    if (error) throw error
    return data
  },

  async grantRolePermission(role, permission, resource = null, description = null) {
    const payload = {
      role,
      permission,
      resource,
      description: description ?? null
    }

    const { error } = await supabase
      .from('role_permissions')
      .upsert(payload, { onConflict: 'role,permission,resource' })

    if (error) throw error
    return true
  },

  async revokeRolePermission(role, permission, resource = null) {
    let query = supabase
      .from('role_permissions')
      .delete()
      .eq('role', role)
      .eq('permission', permission)

    if (resource === null || resource === undefined) {
      query = query.is('resource', null)
    } else {
      query = query.eq('resource', resource)
    }

    const { error } = await query
    if (error) throw error
    return true
  },

  // Get all users (admin only) - via auth.users but we'll use a different approach
  async getAllUsers() {
    // Note: Direct access to auth.users requires service role key
    // For now, we'll get users who have roles assigned
    const { data, error } = await supabase
      .from('user_roles')
      .select('user_id, role')
    
    if (error) throw error
    
    // Get unique user IDs
    const userIds = [...new Set(data.map(r => r.user_id))]
    
    // We can't directly query auth.users, so we'll return what we have
    return userIds.map(userId => {
      const userRoles = data.filter(r => r.user_id === userId).map(r => r.role)
      return {
        id: userId,
        roles: userRoles,
        primary_role: userRoles.includes('admin') ? 'admin' : userRoles[0] || 'user'
      }
    })
  },

  // Check if user has role
  async hasRole(userId, role) {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .eq('role', role)
        .maybeSingle()
      
      if (error) {
        console.error('Error checking role:', error)
        return false
      }
      
      return !!data
    } catch (error) {
      console.error('Exception checking role:', error)
      return false
    }
  },

  // Check if user is creator
  async isCreator(userId) {
    return await this.hasRole(userId, 'creator')
  },

  // Check if user is verifier
  async isVerifier(userId) {
    return await this.hasRole(userId, 'verifier')
  }
}

// Organization and branch helper functions
export const organization = {
  async getOrganizations() {
    const { data, error } = await supabase
      .from('organizations')
      .select('*')
      .order('name', { ascending: true })

    if (error) throw error
    return data || []
  },

  async createOrganization(payload) {
    const { data, error } = await supabase
      .from('organizations')
      .insert(payload)
      .select()
      .single()

    if (error) throw error
    return data
  },

  async updateOrganization(id, updates) {
    const { data, error } = await supabase
      .from('organizations')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) throw error
    return data
  },

  async getBranches(organizationId = null) {
    let query = supabase
      .from('branches')
      .select(`
        *,
        organizations:organization_id (
          id,
          name,
          code
        )
      `)
      .order('name', { ascending: true })

    if (organizationId) {
      query = query.eq('organization_id', organizationId)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async createBranch(payload) {
    const { data, error } = await supabase
      .from('branches')
      .insert(payload)
      .select(`
        *,
        organizations:organization_id (
          id,
          name,
          code
        )
      `)
      .single()

    if (error) throw error
    return data
  },

  async updateBranch(id, updates) {
    const { data, error } = await supabase
      .from('branches')
      .update(updates)
      .eq('id', id)
      .select(`
        *,
        organizations:organization_id (
          id,
          name,
          code
        )
      `)
      .single()

    if (error) throw error
    return data
  },

  async assignUserToBranch(userId, branchId, { is_primary = false, assignedBy = null } = {}) {
    const payload = {
      user_id: userId,
      branch_id: branchId,
      is_primary,
      assigned_by: assignedBy
    }

    const { data, error } = await supabase
      .from('user_branch_map')
      .upsert(payload, { onConflict: 'user_id,branch_id' })
      .select(`
        id,
        user_id,
        branch_id,
        is_primary,
        branches:branch_id (
          id,
          name,
          code,
          organization_id,
          organizations:organization_id (
            id,
            name,
            code
          )
        )
      `)
      .single()

    if (error) throw error
    return data
  },

  async removeUserBranch(mapId) {
    const { error } = await supabase
      .from('user_branch_map')
      .delete()
      .eq('id', mapId)

    if (error) throw error
    return true
  },

  async setPrimaryBranch(userId, branchId) {
    // Reset current primary flags
    const { error: resetError } = await supabase
      .from('user_branch_map')
      .update({ is_primary: false })
      .eq('user_id', userId)

    if (resetError) throw resetError

    const { data, error } = await supabase
      .from('user_branch_map')
      .update({ is_primary: true })
      .eq('user_id', userId)
      .eq('branch_id', branchId)
      .select()
      .single()

    if (error) throw error
    return data
  },

  async getUserBranches(userId) {
    const { data, error } = await supabase
      .from('user_branch_map')
      .select(`
        id,
        user_id,
        is_primary,
        branch_id,
        branches:branch_id (
          id,
          name,
          code,
          organization_id,
          organizations:organization_id (
            id,
            name,
            code
          )
        )
      `)
      .eq('user_id', userId)

    if (error) throw error
    return data || []
  }
}

// Inventory management helper functions
export const inventory = {
  // Get all inventory items
  async getAllItems({ branchId } = {}) {
    let query = supabase
      .from('inventory_items')
      .select('*')
      .order('item_name', { ascending: true })

    if (branchId) {
      query = query.order('item_name', { ascending: true })
    }

    const { data, error } = await query
    if (error) throw error
    return data
  },

  // Get item by ID
  async getItemById(itemId) {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('*')
      .eq('id', itemId)
      .single()
    if (error) throw error
    return data
  },

  // Generate serial number for inventory item
  async generateSerialNumber() {
    const { data, error } = await supabase.rpc('generate_inventory_serial_number')
    if (error) throw error
    return data
  },

  // Upload image to Supabase Storage
  async uploadImage(file, itemId) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')
    
    const fileExt = file.name.split('.').pop()
    const fileName = `${itemId || Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`
    const filePath = `inventory/${fileName}`
    
    const { error: uploadError } = await supabase.storage
      .from('inventory-images')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false
      })
    
    if (uploadError) throw uploadError
    
    // Get public URL
    const { data } = supabase.storage
      .from('inventory-images')
      .getPublicUrl(filePath)
    
    return data.publicUrl
  },

  // Delete image from Supabase Storage
  async deleteImage(imageUrl) {
    if (!imageUrl) return
    
    // Extract file path from URL
    const urlParts = imageUrl.split('/')
    const filePath = urlParts.slice(urlParts.indexOf('inventory')).join('/')
    
    const { error } = await supabase.storage
      .from('inventory-images')
      .remove([filePath])
    
    if (error) console.error('Error deleting image:', error)
  },

  // Create new inventory item
  async createItem(itemData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')
    
    // Generate serial number if not provided
    if (!itemData.serial_number) {
      itemData.serial_number = await this.generateSerialNumber()
    }
    
    const { data, error } = await supabase
      .from('inventory_items')
      .insert([{
        ...itemData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  // Update inventory item
  async updateItem(itemId, updates) {
    const { data, error } = await supabase
      .from('inventory_items')
      .update(updates)
      .eq('id', itemId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // Delete inventory item
  async deleteItem(itemId) {
    const { error } = await supabase
      .from('inventory_items')
      .delete()
      .eq('id', itemId)
    // KAN-88: stock movements, cost layers and sales keep the item (ON DELETE RESTRICT).
    if (error?.code === '23503') {
      const e = new Error('This item has stock movements or sales history, so it cannot be deleted.')
      e.code = 'ITEM_HAS_HISTORY'
      throw e
    }
    if (error) throw error
  },

  // Retire an item that has history instead of deleting it (KAN-88).
  async discontinueItem(itemId) {
    const { error } = await supabase
      .from('inventory_items')
      .update({ status: 'discontinued' })
      .eq('id', itemId)
    if (error) throw error
  },

  // Get low stock items
  async getLowStockItems() {
    const { data, error } = await supabase.rpc('get_low_stock_items')
    if (error) throw error
    return data
  },

  async getBranchStock(branchId) {
    if (!branchId) return []
    const { data, error } = await supabase.rpc('get_branch_stock', {
      p_branch: branchId
    })
    if (error) throw error
    return data || []
  },

  // Create inventory transaction
  async createTransaction(transactionData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('inventory_transactions')
      .insert([{
        ...transactionData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  // Get transactions for an item
  async getItemTransactions(itemId) {
    const { data, error } = await supabase
      .from('inventory_transactions')
      .select('*')
      .eq('item_id', itemId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data
  },

  // Get all transactions
  async getAllTransactions(filters = {}) {
    let query = supabase
      .from('inventory_transactions')
      .select(`
        *,
        inventory_items (
          item_code,
          item_name,
          category
        ),
        inventory_locations!inventory_transactions_location_id_fkey (
          name,
          branch_id
        ),
        target_location:inventory_locations!inventory_transactions_target_location_id_fkey (
          name,
          branch_id
        )
      `)
      .order('created_at', { ascending: false })

    if (filters.item_id) {
      query = query.eq('item_id', filters.item_id)
    }
    if (filters.transaction_type) {
      query = query.eq('transaction_type', filters.transaction_type)
    }
    if (filters.branch_id) {
      query = query.eq('branch_id', filters.branch_id)
    }
    if (filters.location_id) {
      query = query.eq('location_id', filters.location_id)
    }
    if (filters.start_date) {
      query = query.gte('created_at', filters.start_date)
    }
    if (filters.end_date) {
      query = query.lte('created_at', filters.end_date)
    }

    const { data, error } = await query
    if (error) throw error
    return data
  },

  // Suppliers
  async getSuppliers() {
    const { data, error } = await supabase
      .from('inventory_suppliers')
      .select('*')
      .order('name', { ascending: true })
    if (error) throw error
    return data || []
  },

  async createSupplier(payload) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('inventory_suppliers')
      .insert([{ ...payload, created_by: user.id }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async updateSupplier(id, updates) {
    const { data, error } = await supabase
      .from('inventory_suppliers')
      .update(updates)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },
 
  // Locations: direct query, no session cache
  async getLocations(branchId = null) {
    let query = supabase
      .from('inventory_locations')
      .select('*')
      .order('is_default', { ascending: false })
      .order('name', { ascending: true })

    if (branchId) {
      query = query.eq('branch_id', branchId)
    }

    const { data, error } = await query
    if (error) throw error
    return (data || []).map((loc) => ({
      id: loc.id,
      branch_id: loc.branch_id,
      name: loc.name,
      code: loc.code,
      description: loc.description,
      is_default: loc.is_default
    }))
  },

  async createLocation(payload) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('inventory_locations')
      .insert([{ ...payload, created_by: user.id }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async setDefaultLocation(locationId, branchId) {
    if (!locationId || !branchId) return
    const { error: resetError } = await supabase
      .from('inventory_locations')
      .update({ is_default: false })
      .eq('branch_id', branchId)
    if (resetError) throw resetError

    const { data, error } = await supabase
      .from('inventory_locations')
      .update({ is_default: true })
      .eq('id', locationId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  // Purchase orders
  async createPurchaseOrder(order, items) {
    const { data, error } = await supabase.rpc('create_purchase_order', {
      po_data: order,
      po_items: items
    })
    if (error) throw error
    return data
  },

  async getPurchaseOrders(filters = {}) {
    let query = supabase
      .from('inv_purchase_orders')
      .select('*')
      .order('created_at', { ascending: false })

    if (filters.status) {
      query = query.eq('status', filters.status)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async getPurchaseOrderById(id) {
    const { data, error } = await supabase
      .from('inv_purchase_orders')
      .select(`*, purchase_order_items:inv_purchase_order_items (id, item_id, quantity, unit_price, received_quantity, inventory_items (item_code, item_name, unit))`)
      .eq('id', id)
      .single()
    if (error) throw error
    return data
  },

  // Goods receipts
  async recordGoodsReceipt(payload, items) {
    const { data, error } = await supabase.rpc('record_goods_receipt', {
      gr_data: payload,
      gr_items: items
    })
    if (error) throw error
    return data
  },

  async getGoodsReceipts(filters = {}) {
    let query = supabase
      .from('goods_receipts')
      .select('*')
      .order('created_at', { ascending: false })

    if (filters.purchase_order_id) {
      query = query.eq('purchase_order_id', filters.purchase_order_id)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  // Search items
  async searchItems(searchTerm) {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('*')
      .or(`item_code.ilike.%${searchTerm}%,item_name.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%`)
      .order('item_name', { ascending: true })
    if (error) throw error
    return data
  },

  // ============================================
  // Sales & P&L Functions
  // ============================================

  // Create sales transaction
  async createSalesTransaction(salesData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    // Get item cost method and calculate COGS
    const { data: item } = await supabase
      .from('inventory_items')
      .select('cost_method, average_cost, current_stock')
      .eq('id', salesData.item_id)
      .single()

    if (!item) throw new Error('Item not found')
    if (item.current_stock < salesData.quantity) {
      throw new Error('Insufficient stock')
    }

    // Calculate COGS based on cost method
    let unitCost = 0
    if (item.cost_method === 'fifo') {
      const { data: cogs } = await supabase.rpc('get_fifo_cogs', {
        p_item_id: salesData.item_id,
        p_quantity: salesData.quantity
      })
      unitCost = cogs / salesData.quantity
    } else if (item.cost_method === 'lifo') {
      const { data: cogs } = await supabase.rpc('get_lifo_cogs', {
        p_item_id: salesData.item_id,
        p_quantity: salesData.quantity
      })
      unitCost = cogs / salesData.quantity
    } else {
      // Weighted average
      unitCost = item.average_cost || 0
    }

    // Allocate cost layers
    await supabase.rpc('allocate_cost_layers_on_sale', {
      p_item_id: salesData.item_id,
      p_quantity: salesData.quantity,
      p_cost_method: item.cost_method
    })

    // Create sales transaction
    const { data, error } = await supabase
      .from('sales_transactions')
      .insert([{
        ...salesData,
        unit_cost: unitCost,
        created_by: user.id
      }])
      .select()
      .single()

    if (error) throw error

    // Create inventory transaction for stock reduction
    await this.createTransaction({
      item_id: salesData.item_id,
      transaction_type: 'out',
      quantity: salesData.quantity,
      reference_number: salesData.invoice_number || salesData.reference_number,
      reference_type: 'sale',
      notes: `Sale: ${salesData.customer_name || 'N/A'}`
    })

    return data
  },

  // Get all sales transactions
  async getAllSalesTransactions(filters = {}) {
    let query = supabase
      .from('sales_transactions')
      .select(`
        *,
        inventory_items (
          id,
          item_code,
          item_name,
          category
        )
      `)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (filters.startDate) {
      query = query.gte('transaction_date', filters.startDate)
    }
    if (filters.endDate) {
      query = query.lte('transaction_date', filters.endDate)
    }
    if (filters.itemId) {
      query = query.eq('item_id', filters.itemId)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  // Get periodic P&L report
  async getPeriodicPLReport(startDate, endDate) {
    const { data, error } = await supabase.rpc('get_periodic_pl_report', {
      p_start_date: startDate,
      p_end_date: endDate
    })
    if (error) throw error
    return data?.[0] || null
  },

  // Get P&L by item
  async getPLByItem(startDate, endDate) {
    const { data, error } = await supabase.rpc('get_pl_by_item', {
      p_start_date: startDate,
      p_end_date: endDate
    })
    if (error) throw error
    return data || []
  },

  // Update item cost method
  async updateItemCostMethod(itemId, costMethod) {
    const { data, error } = await supabase
      .from('inventory_items')
      .update({ cost_method: costMethod })
      .eq('id', itemId)
      .select()
      .single()
    if (error) throw error
    return data
  }
}

// ============================================
// ACCOUNTING SYSTEM API FUNCTIONS
// ============================================

export const accounting = {
  // ============================================
  // CONTACTS (Customers & Vendors)
  // ============================================

  async getAllContacts(filters = {}) {
    let query = supabase
      .from('contacts')
      .select('*')
      .order('created_at', { ascending: false })

    if (filters.contact_type) {
      query = query.eq('contact_type', filters.contact_type)
    }
    if (filters.status) {
      query = query.eq('status', filters.status)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async getContactById(contactId) {
    const { data, error } = await supabase
      .from('contacts')
      .select('*')
      .eq('id', contactId)
      .single()
    if (error) throw error
    return data
  },

  async createContact(contactData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('contacts')
      .insert([{
        ...contactData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async updateContact(contactId, updates) {
    const { data, error } = await supabase
      .from('contacts')
      .update(updates)
      .eq('id', contactId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  async deleteContact(contactId) {
    const { error } = await supabase
      .from('contacts')
      .delete()
      .eq('id', contactId)
    if (error) throw error
  },

  // ============================================
  // ESTIMATES
  // ============================================

  async generateEstimateNumber() {
    const { data, error } = await supabase.rpc('generate_estimate_number')
    if (error) throw error
    return data
  },

  async createEstimate(estimateData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    // Generate estimate number if not provided
    if (!estimateData.estimate_number) {
      estimateData.estimate_number = await this.generateEstimateNumber()
    }

    const { data, error } = await supabase
      .from('estimates')
      .insert([{
        ...estimateData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async addEstimateItem(estimateId, itemData) {
    const { data, error } = await supabase
      .from('estimate_items')
      .insert([{
        ...itemData,
        estimate_id: estimateId
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getAllEstimates(filters = {}) {
    let query = supabase
      .from('estimates')
      .select(`
        *,
        contacts (
          id,
          company_name,
          contact_name,
          email,
          phone
        )
      `)
      .order('estimate_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (filters.customer_id) {
      query = query.eq('customer_id', filters.customer_id)
    }
    if (filters.status) {
      query = query.eq('status', filters.status)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async getEstimateWithItems(estimateId) {
    const { data: estimate, error: estimateError } = await supabase
      .from('estimates')
      .select(`
        *,
        contacts (*),
        estimate_items (
          *,
          inventory_items (
            item_code,
            item_name,
            unit
          )
        )
      `)
      .eq('id', estimateId)
      .single()

    if (estimateError) throw estimateError
    return estimate
  },

  // ============================================
  // INVOICES
  // ============================================

  async generateInvoiceNumber() {
    const { data, error } = await supabase.rpc('generate_invoice_number')
    if (error) throw error
    return data
  },

  async createInvoice(invoiceData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    // Generate invoice number if not provided
    if (!invoiceData.invoice_number) {
      invoiceData.invoice_number = await this.generateInvoiceNumber()
    }

    const { data, error } = await supabase
      .from('invoices')
      .insert([{
        ...invoiceData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async addInvoiceItem(invoiceId, itemData) {
    const { data, error } = await supabase
      .from('invoice_items')
      .insert([{
        ...itemData,
        invoice_id: invoiceId
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getInvoiceWithItems(invoiceId) {
    const { data: invoice, error: invoiceError } = await supabase
      .from('invoices')
      .select(`
        *,
        contacts (*),
        invoice_items (
          *,
          inventory_items (
            item_code,
            item_name,
            unit
          )
        ),
        invoice_payments (*)
      `)
      .eq('id', invoiceId)
      .single()

    if (invoiceError) throw invoiceError
    return invoice
  },

  async getAllInvoices(filters = {}) {
    let query = supabase
      .from('invoices')
      .select(`
        *,
        contacts (
          id,
          company_name,
          contact_name,
          email,
          phone
        )
      `)
      .order('invoice_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (filters.customer_id) {
      query = query.eq('customer_id', filters.customer_id)
    }
    if (filters.status) {
      query = query.eq('status', filters.status)
    }
    if (filters.start_date) {
      query = query.gte('invoice_date', filters.start_date)
    }
    if (filters.end_date) {
      query = query.lte('invoice_date', filters.end_date)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async updateInvoice(invoiceId, updates) {
    const { data, error } = await supabase
      .from('invoices')
      .update(updates)
      .eq('id', invoiceId)
      .select()
      .single()
    if (error) throw error
    return data
  },

  async recordInvoicePayment(paymentData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('invoice_payments')
      .insert([{
        ...paymentData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getAccountsReceivable() {
    const { data, error } = await supabase.rpc('get_accounts_receivable_summary')
    if (error) throw error
    return data || []
  },

  // ============================================
  // PURCHASE ORDERS & BILLS
  // ============================================

  async generatePONumber() {
    const { data, error } = await supabase.rpc('generate_po_number')
    if (error) throw error
    return data
  },

  async generateBillNumber() {
    const { data, error } = await supabase.rpc('generate_bill_number')
    if (error) throw error
    return data
  },

  async createPurchaseOrder(poData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    if (!poData.po_number) {
      poData.po_number = await this.generatePONumber()
    }

    const { data, error } = await supabase
      .from('inv_purchase_orders')
      .insert([{
        ...poData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async addPurchaseOrderItem(poId, itemData) {
    const { data, error } = await supabase
      .from('inv_purchase_order_items')
      .insert([{
        ...itemData,
        po_id: poId
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getAllPurchaseOrders(filters = {}) {
    let query = supabase
      .from('inv_purchase_orders')
      .select(`
        *,
        contacts (
          id,
          company_name,
          contact_name,
          email,
          phone
        )
      `)
      .order('po_date', { ascending: false })

    if (filters.vendor_id) {
      query = query.eq('vendor_id', filters.vendor_id)
    }
    if (filters.status) {
      query = query.eq('status', filters.status)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async createBill(billData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    if (!billData.bill_number) {
      billData.bill_number = await this.generateBillNumber()
    }

    const { data, error } = await supabase
      .from('bills')
      .insert([{
        ...billData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async addBillItem(billId, itemData) {
    const { data, error } = await supabase
      .from('bill_items')
      .insert([{
        ...itemData,
        bill_id: billId
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getAllBills(filters = {}) {
    let query = supabase
      .from('bills')
      .select(`
        *,
        contacts (
          id,
          company_name,
          contact_name,
          email,
          phone
        )
      `)
      .order('bill_date', { ascending: false })

    if (filters.vendor_id) {
      query = query.eq('vendor_id', filters.vendor_id)
    }
    if (filters.status) {
      query = query.eq('status', filters.status)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async recordBillPayment(paymentData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('bill_payments')
      .insert([{
        ...paymentData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getAccountsPayable() {
    const { data, error } = await supabase.rpc('get_accounts_payable_summary')
    if (error) throw error
    return data || []
  },

  // ============================================
  // BANKING
  // ============================================

  async getAllBankAccounts() {
    const { data, error } = await supabase
      .from('bank_accounts')
      .select('*')
      .order('account_name', { ascending: true })
    if (error) throw error
    return data || []
  },

  async createBankAccount(accountData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('bank_accounts')
      .insert([{
        ...accountData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getBankTransactions(filters = {}) {
    let query = supabase
      .from('bank_transactions')
      .select(`
        *,
        bank_accounts (
          account_name,
          bank_name
        )
      `)
      .order('transaction_date', { ascending: false })

    if (filters.bank_account_id) {
      query = query.eq('bank_account_id', filters.bank_account_id)
    }
    if (filters.start_date) {
      query = query.gte('transaction_date', filters.start_date)
    }
    if (filters.end_date) {
      query = query.lte('transaction_date', filters.end_date)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async createBankTransaction(transactionData) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('bank_transactions')
      .insert([{
        ...transactionData,
        created_by: user.id
      }])
      .select()
      .single()
    if (error) throw error
    return data
  },

  // ============================================
  // TAX MANAGEMENT
  // ============================================

  async getAllTaxRates() {
    const { data, error } = await supabase
      .from('tax_rates')
      .select('*')
      .eq('is_active', true)
      .order('tax_name', { ascending: true })
    if (error) throw error
    return data || []
  },

  async createTaxRate(taxData) {
    const { data, error } = await supabase
      .from('tax_rates')
      .insert([taxData])
      .select()
      .single()
    if (error) throw error
    return data
  },

  async getAllTaxCategories() {
    const { data, error } = await supabase
      .from('tax_categories')
      .select(`
        *,
        tax_rates (*)
      `)
      .order('category_name', { ascending: true })
    if (error) throw error
    return data || []
  }
}

// Approved devices for Group cells (database/22_cell_grouping_devices.sql): a random secret key kept
// in this browser identifies the device; the database stores only its hash.
const DEVICE_KEY_STORAGE = 'cellGrouping:deviceKey'

function newDeviceKey() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(DEVICE_KEY_STORAGE, key)
  return key
}

function deviceKey({ create = false } = {}) {
  const key = localStorage.getItem(DEVICE_KEY_STORAGE)
  if (key && /^[0-9a-f]{64}$/.test(key)) return key
  return create ? newDeviceKey() : null
}

/** PostgREST "function not found": migration 22 is not installed yet, use the older direct access. */
const functionMissing = (error) => error?.code === 'PGRST202' || /Could not find the function/i.test(error?.message || '')

/** Access problems raised by the database: NOT_SIGNED_IN, NO_PERMISSION, OFFICE_ONLY, DEVICE_NOT_APPROVED. */
const ACCESS_MESSAGES = {
  NOT_SIGNED_IN: 'Your session has expired. Sign in again.',
  NO_PERMISSION: 'You do not have access to Group cells. Ask an administrator for the Operator role.',
  OFFICE_ONLY: 'Group cells is available on the office network only.',
  DEVICE_NOT_APPROVED: 'This device is not approved for Group cells (or its approval was revoked). Reload the page to request access.'
}

function accessError(error) {
  const code = Object.keys(ACCESS_MESSAGES).find((c) => (error?.message || '').includes(c))
  const e = new Error(code ? ACCESS_MESSAGES[code] : error?.message || 'Request failed')
  if (code) e.accessProblem = code
  return e
}

// Cell grouping: role checks and published LFP/NMC rules (database/19_add_cell_grouping.sql)
export const cellGrouping = {
  /** Whether the signed-in user may publish rules and/or process grading reports (checks all their roles). */
  async getAccess() {
    const check = async (permission) => {
      const { data, error } = await supabase.rpc('current_user_has_any_permission', {
        check_permission: permission,
        check_resource: 'cell_grouping'
      })
      if (error) {
        console.error(`Error checking ${permission}:`, error)
        return false
      }
      return Boolean(data)
    }
    const [canManageRules, canProcessReports, canAdmin] = await Promise.all([
      check('manage_grouping_rules'),
      check('process_grading_reports'),
      check('admin_cell_grading') // KAN-167: grading history, NA page, devices, office network
    ])
    return { canManageRules, canProcessReports, canAdmin }
  },

  /** Newest published rules per chemistry: { [chemistry]: { id, chemistry, file_name, yaml_text, uploaded_by_email, uploaded_at } } */
  async getPublishedRules() {
    // Checked every time: permission + office network + approved device (admins exempt).
    let { data, error } = await supabase.rpc('cell_grouping_published_rules', { p_device_key: deviceKey() })
    if (error && functionMissing(error)) {
      ;({ data, error } = await supabase
        .from('cell_grouping_rules')
        .select('id, chemistry, file_name, yaml_text, uploaded_by_email, uploaded_at')
        .order('uploaded_at', { ascending: false }))
    }
    if (error) throw accessError(error)
    const latest = {}
    for (const row of data || []) {
      if (!latest[row.chemistry]) latest[row.chemistry] = row
    }
    return latest
  },

  /**
   * Office-network status for Group cells (database/20_cell_grouping_office_network.sql):
   * { configured, fromOffice, isAdmin, clientIp }. Returns null when the migration is not installed.
   */
  async getOfficeStatus() {
    const { data, error } = await supabase.rpc('cell_grouping_office_status')
    if (error) {
      console.warn('Office status unavailable:', error.message)
      return null
    }
    return {
      configured: Boolean(data?.configured),
      fromOffice: Boolean(data?.from_office),
      isAdmin: Boolean(data?.is_admin),
      clientIp: data?.client_ip ?? null,
      ipHeaders: data?.ip_headers ?? null
    }
  },

  /** Allowed office IPs / ranges (admins only). */
  async listOfficeIps() {
    const { data, error } = await supabase
      .from('cell_grouping_office_ips')
      .select('ip_range, label, created_at')
      .order('created_at', { ascending: true })
    if (error) throw error
    return data || []
  },

  async addOfficeIp(ipRange, label) {
    const { error } = await supabase.from('cell_grouping_office_ips').insert({ ip_range: ipRange, label: label || null })
    if (error) throw error
  },

  async removeOfficeIp(ipRange) {
    const { error } = await supabase.from('cell_grouping_office_ips').delete().eq('ip_range', ipRange)
    if (error) throw error
  },

  /**
   * Records one successful grouping run in the grading history (database/21_cell_grouping_runs.sql):
   * uploads the input and the grouped CSV to the private bucket, then adds the run row.
   * run = { chemistry, rulesId, rulesFileName, inputKind, inputFileName, inputFileCount, inputFileNames,
   *         cellsRead, cellsRemoved, cellsNotConverted, summary: { cellsGrouped, groupCounts, unassignedCount, rejectedCount },
   *         inputFile: { name, data: Uint8Array|string, type }, reportFile: { name, data: string, type },
   *         rawInputFile?: { name, data: Uint8Array, type },   (LFP: the raw per-cell files as one ZIP; migration 24)
   *         rerunOf?: string }   (the run whose NA cells this reruns; no input file then; migration 25)
   */
  async recordRun(run) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('Not signed in')
    const id = crypto.randomUUID()
    const now = new Date()
    const folder = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}`
    const safe = (name) => String(name || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120)
    const upload = async (kind, file) => {
      if (!file) return null
      const path = `${folder}/${kind}/${safe(file.name)}`
      const body = new Blob([file.data], { type: file.type || 'application/octet-stream' })
      const { error } = await supabase.storage.from('cell-grouping-runs').upload(path, body, { contentType: body.type, upsert: false })
      if (error) throw new Error(`Could not save the ${kind} file: ${error.message}`)
      return path
    }
    const pathFor = (kind, file) => (file ? `${folder}/${kind}/${safe(file.name)}` : null)
    const inputPath = pathFor('input', run.inputFile)
    const reportPath = pathFor('report', run.reportFile)
    const rawPath = pathFor('raw', run.rawInputFile)
    const row = {
      id,
      chemistry: run.chemistry,
      rules_id: run.rulesId ?? null,
      rules_file_name: run.rulesFileName ?? null,
      input_kind: run.inputKind,
      input_file_name: run.inputFileName,
      input_file_count: run.inputFileCount ?? 1,
      input_file_names: run.inputFileNames ?? null,
      cells_read: run.cellsRead ?? null,
      cells_removed: run.cellsRemoved ?? 0,
      cells_not_converted: run.cellsNotConverted ?? 0,
      cells_grouped: run.summary.cellsGrouped,
      group_counts: run.summary.groupCounts,
      unassigned_count: run.summary.unassignedCount,
      rejected_count: run.summary.rejectedCount,
      input_path: inputPath,
      report_path: reportPath,
      raw_input_path: rawPath,
      // a rerun of the NA cells of an earlier run (migration 25); the database keeps that run's input
      ...(run.rerunOf ? { rerun_of: run.rerunOf } : {})
    }
    // Checked every time (permission + office network + approved device); the files can only be
    // uploaded for a run recorded this way.
    const { error } = await supabase.rpc('cell_grouping_record_run', { p_device_key: deviceKey(), p_run: row })
    if (error && functionMissing(error) && run.rerunOf) {
      throw new Error('Reruns need database/25_cell_grouping_na_reruns.sql in Supabase.')
    }
    if (error && functionMissing(error)) {
      // migration 22 not installed: files first, then the row (migration 21 policies; no raw files)
      await upload('input', run.inputFile)
      await upload('report', run.reportFile)
      const { raw_input_path: _raw, ...legacyRow } = row
      const { error: insertError } = await supabase.from('cell_grouping_runs').insert({ ...legacyRow, user_id: user.id, user_email: user.email ?? null })
      if (insertError) throw new Error(`Could not record the run: ${insertError.message}`)
      return id
    }
    if (error) throw accessError(error)
    await upload('input', run.inputFile)
    await upload('report', run.reportFile)
    if (run.rawInputFile) {
      try {
        await upload('raw', run.rawInputFile)
      } catch (e) {
        // the database only accepts this upload once migration 24 is installed
        throw new Error(`${e.message}. The run and its converted input were saved; if this keeps happening, run database/24_cell_grouping_raw_inputs.sql in Supabase.`)
      }
    }
    return id
  },

  /**
   * This browser's device status: { installed, approvalOn, status: 'unknown'|'pending'|'active'|'rejected'|'revoked', name, problem }.
   * installed = false when migration 22 is not installed (no device approval).
   */
  async getDeviceStatus() {
    const { data, error } = await supabase.rpc('cell_grouping_device_status', { p_device_key: deviceKey() })
    if (error) {
      if (functionMissing(error)) return { installed: false, approvalOn: false, status: 'unknown', name: null, problem: null }
      throw error
    }
    return { installed: true, approvalOn: Boolean(data?.approval_on), status: data?.status ?? 'unknown', name: data?.name ?? null, problem: data?.problem ?? null }
  },

  /** Asks an administrator to approve this device. A revoked/rejected key is replaced by a new one. */
  async requestDevice(name) {
    const ask = async (key) => {
      const { data, error } = await supabase.rpc('cell_grouping_request_device', { p_device_key: key, p_name: name, p_user_agent: navigator.userAgent })
      if (error) throw new Error(error.message)
      return data?.status
    }
    let status = await ask(deviceKey({ create: true }))
    if (status === 'revoked' || status === 'rejected') status = await ask(newDeviceKey())
    return status
  },

  /** All devices (admins only). */
  async listDevices() {
    const { data, error } = await supabase
      .from('cell_grouping_devices')
      .select('id, name, asset_tag, mac_address, status, user_agent, requested_by_email, requested_at, decided_by_email, decided_at, revoked_by_email, revoked_at')
      .order('requested_at', { ascending: false })
    if (error) throw error
    return data || []
  },

  /** Admin decision: action = 'approve' | 'reject' | 'revoke'; labels = { name, assetTag, macAddress } (approve only). */
  async decideDevice(id, action, labels = {}) {
    const { error } = await supabase.rpc('cell_grouping_decide_device', {
      p_id: id,
      p_action: action,
      p_name: labels.name ?? null,
      p_asset_tag: labels.assetTag ?? null,
      p_mac_address: labels.macAddress ?? null
    })
    if (error) throw new Error(error.message)
  },

  /** Grading history (admins only; enforced by RLS). Newest first. filters: { from, to, chemistry } (ISO dates). */
  async listRuns({ from, to, chemistry } = {}) {
    let query = supabase.from('cell_grouping_runs').select('*').order('created_at', { ascending: false }).limit(1000)
    if (from) query = query.gte('created_at', from)
    if (to) query = query.lt('created_at', to)
    if (chemistry) query = query.eq('chemistry', chemistry)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  /** Short-lived download link for a saved run file (admins only). */
  async runFileUrl(path) {
    const { data, error } = await supabase.storage.from('cell-grouping-runs').createSignedUrl(path, 120, { download: true })
    if (error) throw error
    return reachableUrl(data.signedUrl)
  },

  /** A saved run file read as text, e.g. the grouped report CSV (admins; processors: the report of a run to rerun). */
  async runFileText(path) {
    const { data, error } = await supabase.storage.from('cell-grouping-runs').download(path)
    if (error) throw new Error(`Could not read ${path}: ${error.message}`)
    return await data.text()
  },

  /**
   * Runs that still have NA cells and were graded with older rules than the newest published ones
   * of their chemistry, not rerun yet (database/25_cell_grouping_na_reruns.sql). Operators and admins;
   * checked every time like every Group cells call. null when migration 25 is not installed.
   */
  async listRerunCandidates() {
    const { data, error } = await supabase.rpc('cell_grouping_rerun_candidates', { p_device_key: deviceKey() })
    if (error && functionMissing(error)) return null
    if (error) throw accessError(error)
    return data || []
  },

  /** One published rules version by id (the rules a run used), or null. */
  async getRulesVersion(id) {
    if (!id) return null
    const { data, error } = await supabase
      .from('cell_grouping_rules')
      .select('id, chemistry, file_name, yaml_text, uploaded_by_email, uploaded_at')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    return data
  },

  /** Publishes a new version of the rules for one chemistry (admin only; enforced by RLS). */
  async publishRules(chemistry, fileName, yamlText) {
    const user = await auth.getCurrentUser()
    if (!user) throw new Error('Not signed in')
    const { data, error } = await supabase
      .from('cell_grouping_rules')
      .insert({
        chemistry,
        file_name: fileName,
        yaml_text: yamlText,
        uploaded_by: user.id,
        uploaded_by_email: user.email ?? null
      })
      .select('id, chemistry, file_name, yaml_text, uploaded_by_email, uploaded_at')
      .single()
    if (error) throw error
    return data
  }
}

// Voice typing (KAN-150): sends a recording to the Edge Function supabase/functions/speech-to-text,
// which passes it to Sarvam AI. Resolves { text } or rejects with an Error carrying .code
// (see src/lib/speech/cloud.ts for the codes).
export const speech = {
  async transcribe(blob, lang, fileName = 'speech.webm') {
    const form = new FormData()
    form.append('file', blob, fileName)
    form.append('lang', lang)
    const { data, error } = await supabase.functions.invoke('speech-to-text', { body: form })
    if (error) {
      let code = 'failed'
      let message = error.message
      const status = error.context?.status
      try {
        const body = await error.context?.json?.()
        if (body?.code) code = body.code
        if (body?.error) message = body.error
      } catch {
        // not JSON
      }
      if (error.name === 'FunctionsFetchError') code = typeof navigator !== 'undefined' && navigator.onLine === false ? 'network' : 'not_set_up'
      else if (status === 404) code = 'not_set_up'
      const err = new Error(message)
      err.code = code
      throw err
    }
    return { text: String(data?.text ?? '') }
  },

  // Live voice typing (KAN-152): where to connect and the token to send first
  // (supabase/functions/speech-stream). Null when not signed in or no project is set.
  async liveConnection() {
    if (!supabaseUrl) return null
    // The backup route carries no live connection: record-and-send is used instead.
    if (supabaseRoute?.current() === 'backup') return null
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token) return null
    return { url: liveUrl(supabaseUrl), token }
  }
}

// User accounts are created by administrators only (public sign-up is switched off).
// Calls the Edge Function supabase/functions/admin-create-user, which checks the caller is an admin.
export const adminUsers = {
  async create({ email, password, fullName, roles = [] }) {
    const { data, error } = await supabase.functions.invoke('admin-create-user', {
      body: { email, password, fullName, roles }
    })
    if (error) {
      // The function's own message (e.g. "Only administrators…") is in the response body.
      let message = error.message
      try {
        const body = await error.context?.json?.()
        if (body?.error) message = body.error
      } catch {
        // not JSON
      }
      if (error.name === 'FunctionsFetchError' || /not found|404/i.test(message)) {
        message = 'The admin-create-user function is not deployed yet. See supabase/functions/admin-create-user/README.md, or add the user in Supabase → Authentication → Add user.'
      }
      throw new Error(message)
    }
    return data
  },

  /** KAN-254: the administrator sets a new password for a user (Edge Function admin-set-password). */
  async setPassword(userId, password) {
    const { data, error } = await supabase.functions.invoke('admin-set-password', { body: { userId, password } })
    if (error) {
      let message = error.message
      try {
        const body = await error.context?.json?.()
        if (body?.error) message = body.error
      } catch {
        // not JSON
      }
      if (error.name === 'FunctionsFetchError' || /not found|404/i.test(message) && !/could not reset/i.test(message)) {
        message = 'The admin-set-password function is not deployed yet. Until it is, reset the password in Supabase → Authentication → Users.'
      }
      throw new Error(message)
    }
    return data
  },

  /** KAN-256: block sign-in and remove the roles (kept for Enable); history keeps the name. Not yourself. */
  disable: (userId) => manageUser('disable', userId),
  /** KAN-256: allow sign-in again and give the kept roles back. */
  enable: (userId) => manageUser('enable', userId),
  /** KAN-256: delete for good; refused when the account has any record (see usage). */
  remove: (userId) => manageUser('delete', userId),

  /** KAN-256: records that point to the user as [{ record: 'table.column', n }]; empty = never used, may be deleted. */
  async usage(userId) {
    const { data, error } = await supabase.rpc('admin_user_usage', { p_user: userId })
    if (error) throw error
    return (data || []).map((r) => ({ record: r.record, n: Number(r.n) }))
  },

  /** KAN-256: users disabled in Admin Studio: Map user_id -> { disabled_at, disabled_roles }. Empty before the migration. */
  async listDisabled() {
    const { data, error } = await supabase.rpc('admin_disabled_users')
    if (error) {
      console.warn('admin_disabled_users:', error.message)
      return new Map()
    }
    return new Map((data || []).map((r) => [r.user_id, { disabled_at: r.disabled_at, disabled_roles: r.disabled_roles || [] }]))
  }
}

// KAN-256: Edge Function admin-manage-user (disable / enable / delete a user).
async function manageUser(action, userId) {
  const { data, error } = await supabase.functions.invoke('admin-manage-user', { body: { action, userId } })
  if (error) {
    let body = null
    try {
      body = await error.context?.json?.()
    } catch {
      // not JSON
    }
    if (body?.error) throw new Error(body.error)
    if (error.name === 'FunctionsFetchError' || error.context?.status === 404) {
      throw new Error('The admin-manage-user function is not deployed yet. Until it is, disable or delete users in Supabase → Authentication → Users.')
    }
    throw new Error(error.message)
  }
  return data
}

// Service job cards (vehicle / electronics / battery service types; database/schema, vs_* objects).
// Status changes and spares go through RPCs. Spares are free text (KAN-94); only spares
// taken from inventory before that return stock when removed.
const vsCheck = ({ error }) => {
  if (error) throw error
}

// Job cards with their vehicle and unit (vs_vehicles / vs_units, KAN-85).
const VS_CARD_SELECT = '*, vehicle:vs_vehicles!vs_job_cards_vehicle_id_fkey(*), unit:vs_units!vs_job_cards_unit_id_fkey(*)'

/** vs_kaizens row with embedded countermeasures and link ids -> Kaizen. */
const kaizenFromRow = ({ vs_kaizen_countermeasures: cms, vs_kaizen_links: links, ...k }) => ({
  ...k,
  countermeasures: (cms || []).slice().sort((a, b) => a.due_date.localeCompare(b.due_date) || a.created_at.localeCompare(b.created_at)),
  linkCount: (links || []).length
})

export const vehicleService = {
  /** Which vehicle service actions the signed-in user may take (checks all their roles). */
  async getAccess() {
    const check = async (permission) => {
      const { data, error } = await supabase.rpc('vehicle_service_can', { p_permission: permission })
      if (error) {
        console.error(`Error checking ${permission}:`, error)
        return false
      }
      return Boolean(data)
    }
    const [canView, canManageJobCards, canRecordCharges, canManageSetup, canRecordOwnWork, canSeeCost, isServiceAdmin] = await Promise.all([
      check('view_job_cards'),
      check('manage_job_cards'),
      check('record_job_charges'),
      check('manage_service_setup'),
      check('record_own_work'),
      check('view_technician_cost'),
      check('admin_service') // KAN-167: reopen, move back a phase, close without delivery
    ])
    return { canView, canManageJobCards, canRecordCharges, canManageSetup, canRecordOwnWork, canSeeCost, isServiceAdmin }
  },

  async listJobCards({ status, serviceTypeId, search, from, to } = {}) {
    let query = supabase.from('vs_job_cards').select(VS_CARD_SELECT).order('received_at', { ascending: false }).limit(500)
    if (status) query = query.eq('status', status)
    if (serviceTypeId) query = query.eq('service_type_id', serviceTypeId)
    if (from) query = query.gte('received_at', from)
    if (to) query = query.lte('received_at', `${to}T23:59:59.999Z`)
    const term = search?.trim().replace(/[%,()]/g, ' ')
    if (term) {
      // Vehicles (reg / chassis no.) and units (tag / manufacturer serial) matching the term.
      const number = term.toUpperCase().replace(/[^A-Z0-9]/g, '')
      const [vehicles, units] = await Promise.all([
        number
          ? supabase.from('vs_vehicles').select('id').or(`reg_no.ilike.%${number}%,chassis_no.ilike.%${number}%`).limit(200)
          : Promise.resolve({ data: [] }),
        supabase.from('vs_units').select('id').or(`tag_no.ilike.%${term}%,manufacturer_serial.ilike.%${term}%`).limit(200)
      ])
      if (vehicles.error) throw vehicles.error
      if (units.error) throw units.error
      const parts = [`job_card_no.ilike.%${term}%`, `customer_name.ilike.%${term}%`, `customer_phone.ilike.%${term}%`]
      if (vehicles.data.length) parts.push(`vehicle_id.in.(${vehicles.data.map((v) => v.id).join(',')})`)
      if (units.data.length) parts.push(`unit_id.in.(${units.data.map((u) => u.id).join(',')})`)
      query = query.or(parts.join(','))
    }
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async getJobCard(id) {
    const [card, revisions, problems, checks, stageLogs, spares, labour, phaseLog, deviations, andonCalls, contacts, quoteLines, quotations, waits, qualityChecks, handover, carryItems, signatures] = await Promise.all([
      supabase.from('vs_job_cards').select(VS_CARD_SELECT).eq('id', id).single(),
      supabase.from('vs_job_card_delivery_revisions').select('*').eq('job_card_id', id).order('revised_at'),
      supabase.from('vs_job_card_problems').select('*').eq('job_card_id', id).order('sort_order').order('created_at'),
      supabase.from('vs_job_card_checks').select('*').eq('job_card_id', id).order('sort_order').order('created_at'),
      supabase.from('vs_job_card_stage_logs').select('*').eq('job_card_id', id).order('started_at'),
      supabase.from('vs_job_card_spares').select('*').eq('job_card_id', id).order('created_at'),
      supabase.from('vs_job_card_labour').select('*').eq('job_card_id', id).order('created_at'),
      supabase.from('vs_job_card_phase_log').select('*').eq('job_card_id', id).order('entered_at'),
      supabase.from('vs_job_card_deviations').select('*').eq('job_card_id', id).order('detected_at'),
      supabase.from('vs_andon_calls').select('*').eq('job_card_id', id).order('raised_at'),
      supabase.from('vs_customer_contacts').select('*').eq('job_card_id', id).order('contacted_at'),
      supabase.from('vs_job_card_quote_lines').select('*').eq('job_card_id', id).order('sort_order').order('created_at'),
      supabase.from('vs_job_card_quotations').select('*').eq('job_card_id', id).order('version'),
      supabase.from('vs_job_card_waits').select('*').eq('job_card_id', id).order('started_at'),
      supabase.from('vs_job_card_quality_checks').select('*, items:vs_job_card_quality_check_items(*)').eq('job_card_id', id).order('checked_at'),
      supabase.from('vs_job_card_handovers').select('*').eq('job_card_id', id).maybeSingle(),
      supabase.from('vs_job_card_carry_items').select('*').eq('job_card_id', id).order('created_at'),
      supabase.from('vs_signatures').select('*').eq('job_card_id', id).order('signed_at')
    ])
    for (const r of [card, revisions, problems, checks, stageLogs, spares, labour, phaseLog, deviations, andonCalls, contacts, quoteLines, quotations, waits, qualityChecks, handover, carryItems, signatures]) vsCheck(r)
    const sourceIds = [...new Set((problems.data || []).map((p) => p.comeback_of_problem_id).filter(Boolean))]
    let comebackSources = []
    if (sourceIds.length) {
      const src = await supabase.from('vs_job_card_problems').select('id, description, job_card_id, vs_job_cards(job_card_no, delivered_at)').in('id', sourceIds)
      vsCheck(src)
      comebackSources = (src.data || []).map((p) => ({
        problem_id: p.id,
        description: p.description,
        job_card_id: p.job_card_id,
        job_card_no: p.vs_job_cards?.job_card_no ?? '—',
        delivered_at: p.vs_job_cards?.delivered_at ?? null
      }))
    }
    return {
      comebackSources,
      card: card.data,
      revisions: revisions.data || [],
      problems: problems.data || [],
      checks: checks.data || [],
      stageLogs: stageLogs.data || [],
      spares: spares.data || [],
      labour: labour.data || [],
      phaseLog: phaseLog.data || [],
      deviations: deviations.data || [],
      andonCalls: andonCalls.data || [],
      contacts: contacts.data || [],
      quoteLines: quoteLines.data || [],
      quotations: quotations.data || [],
      waits: waits.data || [],
      qualityChecks: qualityChecks.data || [],
      handover: handover.data ?? null,
      carryItems: carryItems.data || [],
      signatures: signatures.data || []
    }
  },

  async scheduleProblem(problemId, technicianId, startIso, endIso) {
    vsCheck(await supabase.rpc('vs_schedule_problem', { p_problem: problemId, p_technician: technicianId, p_start: startIso, p_end: endIso }))
  },

  async unscheduleProblem(problemId) {
    vsCheck(await supabase.rpc('vs_unschedule_problem', { p_problem: problemId }))
  },

  async listTechnicianPlans(technicianId) {
    const now = new Date().toISOString()
    const [r, i] = await Promise.all([
      supabase
        .from('vs_job_card_problems')
        .select('id, planned_start_at, planned_end_at')
        .eq('technician_id', technicianId)
        .eq('status', 'open')
        .gte('planned_end_at', now)
        .order('planned_end_at')
        .limit(200),
      // KAN-110: planned inspections take the technician's time too.
      supabase
        .from('vs_job_cards')
        .select('id, inspection_planned_start_at, inspection_planned_end_at')
        .eq('inspection_technician_id', technicianId)
        .eq('status', 'open')
        .is('inspection_done_at', null)
        .gte('inspection_planned_end_at', now)
        .limit(200)
    ])
    vsCheck(r)
    vsCheck(i)
    const inspections = (i.data || []).map((c) => ({ id: c.id, planned_start_at: c.inspection_planned_start_at, planned_end_at: c.inspection_planned_end_at }))
    return [...(r.data || []), ...inspections].sort((a, b) => a.planned_end_at.localeCompare(b.planned_end_at))
  },

  async decideComeback(problemId, confirm, note) {
    const { data, error } = await supabase.rpc('vs_decide_comeback', { p_problem: problemId, p_confirm: confirm, p_note: note })
    if (error) throw error
    return data ?? null
  },

  // KAN-115: link a rework the automatic comeback match missed
  async listReworkCandidates(jobCardId) {
    const { data, error } = await supabase.rpc('vs_rework_candidates', { p_job_card: jobCardId })
    if (error) throw error
    return data || []
  },

  async linkRework(problemId, earlierProblemId, note) {
    const { data, error } = await supabase.rpc('vs_link_rework', { p_problem: problemId, p_earlier: earlierProblemId, p_note: note })
    if (error) throw error
    return data ?? null
  },

  async logFollowUp(jobCardId, channel, reached, outcome, note) {
    vsCheck(await supabase.rpc('vs_log_follow_up', { p_job_card: jobCardId, p_channel: channel, p_reached: reached, p_outcome: outcome, p_note: note }))
  },

  // Skill matrix (KAN-109)
  async listSkillWork(since) {
    const r = await supabase
      .from('vs_job_cards')
      .select('id, service_type_id, delivered_at')
      .not('delivered_at', 'is', null)
      .gte('delivered_at', since)
      .order('delivered_at', { ascending: false })
      .limit(2000)
    vsCheck(r)
    const cards = r.data || []
    const problems = []
    const stageLogs = []
    const cardLogs = []
    const checkItems = []
    const ids = cards.map((c) => c.id)
    // In chunks, to keep request URLs short.
    for (let i = 0; i < ids.length; i += 150) {
      const chunk = ids.slice(i, i + 150)
      const [pr, l, q] = await Promise.all([
        supabase.from('vs_job_card_problems').select('id, job_card_id, technician_id, problem_type_id, estimated_hours, approval, status').in('job_card_id', chunk),
        supabase.from('vs_job_card_stage_logs').select('job_card_id, stage_id, problem_id, technician_id, started_at, ended_at').in('job_card_id', chunk),
        supabase.from('vs_job_card_quality_checks').select('checked_at, items:vs_job_card_quality_check_items(problem_id, passed)').in('job_card_id', chunk)
      ])
      vsCheck(pr)
      vsCheck(l)
      vsCheck(q)
      problems.push(...(pr.data || []))
      // Problem logs for the skill matrix; card-level logs for inspections (KAN-110).
      for (const log of l.data || []) (log.problem_id ? stageLogs : cardLogs).push(log)
      for (const c of q.data || []) for (const item of c.items || []) checkItems.push({ problem_id: item.problem_id, passed: item.passed, checked_at: c.checked_at })
    }
    const cameBack = new Set()
    const probIds = problems.map((p) => p.id)
    for (let i = 0; i < probIds.length; i += 150) {
      const c = await supabase
        .from('vs_job_card_problems')
        .select('comeback_of_problem_id')
        .eq('comeback_state', 'confirmed')
        .in('comeback_of_problem_id', probIds.slice(i, i + 150))
      vsCheck(c)
      for (const row of c.data || []) cameBack.add(row.comeback_of_problem_id)
    }
    return { cards, problems, stageLogs, checkItems, cameBack: [...cameBack], cardLogs }
  },

  async listSkillLevels(technicianId) {
    let query = supabase.from('vs_skill_levels').select('*').order('set_at', { ascending: false }).limit(5000)
    if (technicianId) query = query.eq('technician_id', technicianId)
    const r = await query
    vsCheck(r)
    return r.data || []
  },

  async confirmSkillLevel({ technician_id, problem_type_id, level, suggested_level, note }) {
    const { data: { user } } = await supabase.auth.getUser()
    vsCheck(await supabase.from('vs_skill_levels').insert([{ technician_id, problem_type_id, level, suggested_level, note, set_by: user?.id }]))
  },

  async listSkillPlans(technicianId) {
    let query = supabase.from('vs_skill_plans').select('*').order('closed_at', { ascending: false, nullsFirst: true }).order('next_review_on').limit(2000)
    if (technicianId) query = query.eq('technician_id', technicianId)
    const r = await query
    vsCheck(r)
    return r.data || []
  },

  async saveSkillPlan({ id, ...plan }) {
    vsCheck(id
      ? await supabase.from('vs_skill_plans').update(plan).eq('id', id)
      : await supabase.from('vs_skill_plans').insert([plan]))
  },

  async closeSkillPlan(id, note) {
    vsCheck(await supabase.from('vs_skill_plans').update({ closed_at: new Date().toISOString(), close_note: note }).eq('id', id))
  },

  async listFollowUps() {
    const since = new Date(Date.now() - 120 * 86400000).toISOString()
    const [types, cards] = await Promise.all([
      supabase.from('vs_service_types').select('id, follow_up_days'),
      supabase
        .from('vs_job_cards')
        .select('id, job_card_no, customer_name, customer_phone, service_type_id, delivered_at')
        .not('delivered_at', 'is', null)
        .gte('delivered_at', since)
        .order('delivered_at')
        .limit(500)
    ])
    vsCheck(types)
    vsCheck(cards)
    const days = new Map((types.data || []).map((t) => [t.id, t.follow_up_days]))
    const due = (cards.data || []).filter((c) => days.get(c.service_type_id))
    if (!due.length) return []
    const ids = due.map((c) => c.id)
    const [contacts, declined] = await Promise.all([
      supabase.from('vs_customer_contacts').select('*').in('job_card_id', ids).eq('purpose', 'follow_up').order('contacted_at'),
      supabase.from('vs_job_card_problems').select('job_card_id, description').in('job_card_id', ids).eq('approval', 'declined')
    ])
    vsCheck(contacts)
    vsCheck(declined)
    return due
      .map((card) => ({
        card,
        dueAt: new Date(Date.parse(card.delivered_at) + days.get(card.service_type_id) * 86400000).toISOString(),
        attempts: (contacts.data || []).filter((c) => c.job_card_id === card.id),
        advised: (declined.data || []).filter((p) => p.job_card_id === card.id).map((p) => p.description)
      }))
      .filter((f) => !f.attempts.some((a) => a.reached))
  },

  async recordQualityCheck(jobCardId, checkerId, items, note) {
    const { data, error } = await supabase.rpc('vs_record_quality_check', { p_job_card: jobCardId, p_checker: checkerId, p_items: items, p_note: note })
    if (error) throw error
    return data
  },

  async recordHandover(jobCardId, h) {
    vsCheck(await supabase.rpc('vs_record_handover', {
      p_job_card: jobCardId,
      p_work_explained: h.work_explained,
      p_old_parts_shown: h.old_parts_shown,
      p_advice_given: h.advice_given,
      p_note: h.note
    }))
  },

  async createJobCard(input) {
    const { data, error } = await supabase.from('vs_job_cards').insert([input]).select().single()
    if (error) throw error
    return data
  },

  async updateJobCard(id, changes) {
    vsCheck(await supabase.from('vs_job_cards').update(changes).eq('id', id))
  },

  async completeJobCard(id) {
    vsCheck(await supabase.rpc('vs_complete_job_card', { p_job_card: id }))
  },

  // KAN-113: a reason is needed only when an administrator closes without a delivery.
  async closeJobCard(id, reason = null) {
    vsCheck(await supabase.rpc('vs_close_job_card', { p_job_card: id, p_reason: reason }))
  },

  async reopenJobCard(id) {
    const { data, error } = await supabase.rpc('vs_reopen_job_card', { p_job_card: id })
    if (error) throw error
    return data
  },

  // Delivery dates (vs_revise_job_card_delivery / vs_record_job_card_delivery)
  async reviseDelivery(id, revisedAt, reason) {
    vsCheck(await supabase.rpc('vs_revise_job_card_delivery', { p_job_card: id, p_revised_at: revisedAt, p_reason: reason }))
  },

  async recordDelivery(id, deliveredAt) {
    vsCheck(await supabase.rpc('vs_record_job_card_delivery', { p_job_card: id, p_delivered_at: deliveredAt }))
  },

  async addProblem(jobCardId, problem) {
    vsCheck(await supabase.from('vs_job_card_problems').insert([{ ...problem, job_card_id: jobCardId }]))
  },

  async updateProblem(id, changes) {
    vsCheck(await supabase.from('vs_job_card_problems').update(changes).eq('id', id))
  },

  // Phases and inspection (vs_set_job_card_phase / vs_raise_problem_from_check, KAN-81)
  async setPhase(id, phase) {
    vsCheck(await supabase.rpc('vs_set_job_card_phase', { p_job_card: id, p_phase: phase }))
  },

  async answerCheck(id, changes) {
    vsCheck(await supabase.from('vs_job_card_checks').update(changes).eq('id', id))
  },

  // Photo of a failed check: private bucket, one file per photo (job card id / check id / file).
  async uploadCheckPhoto(check, photo) {
    const path = `${check.job_card_id}/${check.id}/${crypto.randomUUID()}.jpg`
    const { error } = await supabase.storage.from('service-check-photos').upload(path, photo, { contentType: 'image/jpeg', upsert: false })
    if (error) throw new Error(`The photo was not saved: ${error.message}. Try again.`)
    return path
  },

  async getCheckPhoto(path) {
    const { data, error } = await supabase.storage.from('service-check-photos').download(path)
    if (error) throw new Error(`Could not open the photo: ${error.message}`)
    return data
  },

  async addGeneralChecklist(jobCardId, serviceTypeId, visitKind, unitKind) {
    const { data: all, error } = await supabase
      .from('vs_checklist_items')
      .select('id, label, sort_order, action_label, visit_kinds, unit_kind, answer_format, problem_answer, photo_when_not_ok')
      .is('problem_type_id', null)
      .eq('service_type_id', serviceTypeId)
      .eq('active', true)
    if (error) throw error
    const items = generalChecksFor(all || [], visitKind, unitKind)
    if (!items.length) return 0
    vsCheck(await supabase.from('vs_job_card_checks').insert(
      items.map((i) => ({ job_card_id: jobCardId, checklist_item_id: i.id, label: i.label, sort_order: i.sort_order, action_label: i.action_label, answer_format: i.answer_format, problem_answer: i.problem_answer, photo_when_not_ok: i.photo_when_not_ok }))
    ))
    return items.length
  },

  async setVisitKind(jobCardId, kind) {
    vsCheck(await supabase.rpc('vs_set_visit_kind', { p_job_card: jobCardId, p_kind: kind }))
  },

  // KAN-127: field visit carry list and pick-up.
  async addCarryItem(jobCardId, label, quantity) {
    vsCheck(await supabase.rpc('vs_add_carry_item', { p_job_card: jobCardId, p_label: label, p_quantity: quantity }))
  },

  async setCarryItemPacked(itemId, packed) {
    vsCheck(await supabase.rpc('vs_set_carry_item_packed', { p_item: itemId, p_packed: packed }))
  },

  async removeCarryItem(itemId) {
    vsCheck(await supabase.rpc('vs_remove_carry_item', { p_item: itemId }))
  },

  async pickUpVehicle(jobCardId, reason, signature) {
    vsCheck(await supabase.rpc('vs_pick_up_vehicle', {
      p_job_card: jobCardId,
      p_reason: reason,
      p_signer_name: signature ? signature.name : null,
      p_signature: signature ? signature.image : null
    }))
  },

  async raiseProblemFromCheck(checkId) {
    const { data, error } = await supabase.rpc('vs_raise_problem_from_check', { p_check: checkId })
    if (error) throw error
    return data
  },

  async deleteProblem(id) {
    vsCheck(await supabase.from('vs_job_card_problems').delete().eq('id', id))
  },

  async startStage(jobCardId, entry) {
    vsCheck(await supabase.from('vs_job_card_stage_logs').insert([{ ...entry, job_card_id: jobCardId }]))
  },

  async updateStageLog(id, changes) {
    vsCheck(await supabase.from('vs_job_card_stage_logs').update(changes).eq('id', id))
  },

  async deleteStageLog(id) {
    vsCheck(await supabase.from('vs_job_card_stage_logs').delete().eq('id', id))
  },

  async addSpare(problemId, spare) {
    vsCheck(await supabase.rpc('vs_add_job_card_spare', {
      p_problem: problemId,
      p_description: spare.description,
      p_part_no: spare.part_no,
      p_quantity: spare.quantity,
      p_unit_price: spare.unit_price,
      p_gst_pct: spare.gst_pct ?? 18
    }))
  },

  async startAnalysis(problemId, technicianId) {
    vsCheck(await supabase.rpc('vs_start_problem_analysis', { p_problem: problemId, p_technician: technicianId }))
  },

  async finishAnalysis(problemId, findings) {
    vsCheck(await supabase.rpc('vs_finish_problem_analysis', { p_problem: problemId, p_findings: findings }))
  },

  async removeSpare(id) {
    vsCheck(await supabase.rpc('vs_remove_job_card_spare', { p_spare: id }))
  },

  // Spares picked by the technician at repair (KAN-123)
  async listComponentSpares(includeInactive = false) {
    let query = supabase.from('vs_component_spares').select('*').order('description')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return (data || []).map((s) => ({ ...s, unit_price: Number(s.unit_price), gst_pct: Number(s.gst_pct) }))
  },

  async saveComponentSpare({ id, ...item }) {
    vsCheck(id
      ? await supabase.from('vs_component_spares').update(item).eq('id', id)
      : await supabase.from('vs_component_spares').insert([item]))
  },

  async addMySpare(problemId, priceItemId, quantity) {
    const { data, error } = await supabase.rpc('vs_add_my_spare', { p_problem: problemId, p_price_item: priceItemId, p_quantity: quantity })
    if (error) throw error
    return {
      added: Boolean(data?.added),
      limit: data?.limit == null ? null : Number(data.limit),
      used: Number(data?.used ?? 0),
      needed: Number(data?.needed ?? 0),
      andon: Boolean(data?.andon)
    }
  },

  async removeMySpare(id) {
    vsCheck(await supabase.rpc('vs_remove_my_spare', { p_spare: id }))
  },

  async listMySpares(jobCardIds) {
    if (!jobCardIds.length) return []
    const { data, error } = await supabase.from('vs_job_card_spares').select('*').in('job_card_id', jobCardIds).order('created_at')
    if (error) throw error
    return (data || []).map((s) => ({ ...s, unit_price: Number(s.unit_price), gst_pct: Number(s.gst_pct) }))
  },

  async addLabour(jobCardId, problemId, labour) {
    vsCheck(await supabase.from('vs_job_card_labour').insert([{ ...labour, job_card_id: jobCardId, problem_id: problemId }]))
  },

  async deleteLabour(id) {
    vsCheck(await supabase.from('vs_job_card_labour').delete().eq('id', id))
  },

  // Vehicle and unit register (KAN-85)
  async findVehicle(type, number) {
    const value = (number || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (!value) return null
    const { data, error } = await supabase
      .from('vs_vehicles')
      .select('*')
      .eq(type === 'registered' ? 'reg_no' : 'chassis_no', value)
      .maybeSingle()
    if (error) throw error
    return data
  },

  async saveVehicle({ id, ...vehicle }) {
    const { data, error } = id
      ? await supabase.from('vs_vehicles').update(vehicle).eq('id', id).select().single()
      : await supabase.from('vs_vehicles').insert([vehicle]).select().single()
    if (error) throw error
    return data
  },

  async findUnits(term) {
    const value = (term || '').trim().replace(/[%,()]/g, ' ')
    if (!value) return []
    const tag = value.replace(/\s+/g, '').toUpperCase()
    const { data, error } = await supabase
      .from('vs_units')
      .select('*')
      .or(`tag_no.eq.${tag},manufacturer_serial.ilike.%${value}%`)
      .order('created_at', { ascending: false })
      .limit(20)
    if (error) throw error
    return data || []
  },

  async getUnitByTag(tag) {
    const value = (tag || '').trim().replace(/\s+/g, '').toUpperCase()
    if (!value) return null
    const { data, error } = await supabase.from('vs_units').select('*').eq('tag_no', value).maybeSingle()
    if (error) throw error
    return data
  },

  async saveUnit({ id, ...unit }) {
    const { data, error } = id
      ? await supabase.from('vs_units').update(unit).eq('id', id).select().single()
      : await supabase.from('vs_units').insert([unit]).select().single()
    if (error) throw error
    return data
  },

  async markStickerPrinted(unitId) {
    vsCheck(await supabase.from('vs_units').update({ label_printed_at: new Date().toISOString() }).eq('id', unitId))
  },

  async jobCardsFor({ vehicleId, unitId }) {
    let query = supabase.from('vs_job_cards').select(VS_CARD_SELECT).order('received_at', { ascending: false }).limit(100)
    if (vehicleId) query = query.eq('vehicle_id', vehicleId)
    if (unitId) query = query.eq('unit_id', unitId)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async listServiceTypes(includeInactive = false) {
    let query = supabase.from('vs_service_types').select('*').order('sort_order').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveServiceType({ id, ...type }) {
    vsCheck(id
      ? await supabase.from('vs_service_types').update(type).eq('id', id)
      : await supabase.from('vs_service_types').insert([type]))
  },

  async listStages(includeInactive = false) {
    let query = supabase.from('vs_stages').select('*').order('sort_order').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveStage({ id, ...stage }) {
    vsCheck(id
      ? await supabase.from('vs_stages').update(stage).eq('id', id)
      : await supabase.from('vs_stages').insert([stage]))
  },

  async listTechnicians(includeInactive = false) {
    let query = supabase.from('vs_technicians').select('*, vs_technician_service_types (service_type_id)').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return (data || []).map(({ vs_technician_service_types: types, ...t }) => ({
      ...t,
      service_type_ids: (types || []).map((x) => x.service_type_id)
    }))
  },

  async saveTechnician({ id, service_type_ids: typeIds, ...tech }) {
    let techId = id
    if (id) {
      vsCheck(await supabase.from('vs_technicians').update(tech).eq('id', id))
    } else {
      const { data, error } = await supabase.from('vs_technicians').insert([tech]).select('id').single()
      if (error) throw error
      techId = data.id
    }
    if (!typeIds) return
    const { data: current, error } = await supabase.from('vs_technician_service_types').select('service_type_id').eq('technician_id', techId)
    if (error) throw error
    const have = (current || []).map((x) => x.service_type_id)
    const removed = have.filter((t) => !typeIds.includes(t))
    const added = typeIds.filter((t) => !have.includes(t))
    if (removed.length) {
      vsCheck(await supabase.from('vs_technician_service_types').delete().eq('technician_id', techId).in('service_type_id', removed))
    }
    if (added.length) {
      vsCheck(await supabase.from('vs_technician_service_types').insert(added.map((t) => ({ technician_id: techId, service_type_id: t }))))
    }
  },

  // Problem catalog (admins)
  async listProblemTypes(includeInactive = false) {
    let query = supabase.from('vs_problem_types').select('*').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return (data || []).map((t) => ({ ...t, standard_hours: t.standard_hours === null ? null : Number(t.standard_hours), labour_charge: t.labour_charge == null ? null : Number(t.labour_charge) }))
  },

  async saveProblemType({ id, ...type }) {
    vsCheck(id
      ? await supabase.from('vs_problem_types').update(type).eq('id', id)
      : await supabase.from('vs_problem_types').insert([type]))
  },

  async listProblemTypeSpares() {
    const { data, error } = await supabase.from('vs_problem_type_spares').select('*').order('sort_order').order('created_at')
    if (error) throw error
    return data || []
  },

  async saveProblemTypeSpare({ id, ...spare }) {
    vsCheck(id
      ? await supabase.from('vs_problem_type_spares').update(spare).eq('id', id)
      : await supabase.from('vs_problem_type_spares').insert([spare]))
  },

  async deleteProblemTypeSpare(id) {
    vsCheck(await supabase.from('vs_problem_type_spares').delete().eq('id', id))
  },

  /** Inserts new lines (no id) and updates existing ones. */
  async saveQuoteLines(lines) {
    const fields = ({ job_card_id, problem_id, kind, description, part_no, quantity, unit_price, gst_pct, sort_order }) => ({
      job_card_id, problem_id, kind, description: description.trim(), part_no: part_no?.trim() || null, quantity, unit_price, gst_pct, ...(sort_order === undefined ? {} : { sort_order })
    })
    const fresh = lines.filter((l) => !l.id)
    if (fresh.length) vsCheck(await supabase.from('vs_job_card_quote_lines').insert(fresh.map(fields)))
    for (const l of lines.filter((x) => x.id)) {
      vsCheck(await supabase.from('vs_job_card_quote_lines').update(fields(l)).eq('id', l.id))
    }
  },

  async deleteQuoteLine(id) {
    vsCheck(await supabase.from('vs_job_card_quote_lines').delete().eq('id', id))
  },

  async issueQuotation(jobCardId, expectedDeliveryAt, notes) {
    vsCheck(await supabase.rpc('vs_issue_quotation', { p_job_card: jobCardId, p_expected_delivery_at: expectedDeliveryAt, p_notes: notes }))
  },

  async decideProblem(problemId, decision, via, note) {
    vsCheck(await supabase.rpc('vs_decide_problem', { p_problem: problemId, p_decision: decision, p_via: via, p_note: note }))
  },

  async confirmQuotation(jobCardId, firmDeliveryAt) {
    vsCheck(await supabase.rpc('vs_confirm_quotation', { p_job_card: jobCardId, p_firm_delivery_at: firmDeliveryAt }))
  },

  async listChecklistItems(includeInactive = false) {
    let query = supabase.from('vs_checklist_items').select('*').order('sort_order').order('label')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveChecklistItem({ id, ...item }) {
    vsCheck(id
      ? await supabase.from('vs_checklist_items').update(item).eq('id', id)
      : await supabase.from('vs_checklist_items').insert([item]))
  },

  // Time targets and deviations (KAN-95)
  async listPhaseLimits() {
    const { data, error } = await supabase.from('vs_phase_limits').select('*')
    if (error) throw error
    return data || []
  },

  /** Sets a phase's limit for a service type; null removes it (no limit). */
  async savePhaseLimit(serviceTypeId, phase, limitHours) {
    vsCheck(limitHours === null
      ? await supabase.from('vs_phase_limits').delete().eq('service_type_id', serviceTypeId).eq('phase', phase)
      : await supabase.from('vs_phase_limits').upsert([{ service_type_id: serviceTypeId, phase, limit_hours: limitHours }]))
  },

  async listShopCalendars() {
    const [c, h, x] = await Promise.all([
      supabase.from('vs_shop_calendars').select('id, branch_id, time_zone'),
      supabase.from('vs_shop_hours').select('calendar_id, weekday, opens, closes, break_start, break_end').order('weekday'),
      supabase.from('vs_shop_holidays').select('calendar_id, holiday, name').order('holiday')
    ])
    vsCheck(c)
    vsCheck(h)
    vsCheck(x)
    return (c.data || []).map((cal) => ({
      ...cal,
      hours: (h.data || []).filter((r) => r.calendar_id === cal.id).map(({ calendar_id, ...r }) => r),
      holidays: (x.data || []).filter((r) => r.calendar_id === cal.id).map(({ calendar_id, ...r }) => r)
    }))
  },

  async saveShopCalendar(calendarId, timeZone, hours) {
    vsCheck(await supabase.from('vs_shop_calendars').update({ time_zone: timeZone }).eq('id', calendarId))
    const keep = hours.map((h) => h.weekday)
    let remove = supabase.from('vs_shop_hours').delete().eq('calendar_id', calendarId)
    if (keep.length) remove = remove.not('weekday', 'in', `(${keep.join(',')})`)
    vsCheck(await remove)
    if (hours.length) {
      vsCheck(await supabase.from('vs_shop_hours').upsert(hours.map((h) => ({
        calendar_id: calendarId,
        weekday: h.weekday,
        opens: h.opens,
        closes: h.closes,
        break_start: h.break_start || null,
        break_end: h.break_end || null
      }))))
    }
  },

  async createBranchCalendar(branchId) {
    const calendars = await vehicleService.listShopCalendars()
    const base = calendars.find((c) => c.branch_id === null)
    const { data, error } = await supabase
      .from('vs_shop_calendars')
      .insert([{ branch_id: branchId, ...(base ? { time_zone: base.time_zone } : {}) }])
      .select('id')
      .single()
    if (error) throw error
    if (base?.hours.length) vsCheck(await supabase.from('vs_shop_hours').insert(base.hours.map((h) => ({ ...h, calendar_id: data.id }))))
    if (base?.holidays.length) vsCheck(await supabase.from('vs_shop_holidays').insert(base.holidays.map((h) => ({ ...h, calendar_id: data.id }))))
  },

  async deleteShopCalendar(calendarId) {
    vsCheck(await supabase.from('vs_shop_calendars').delete().eq('id', calendarId))
  },

  async addShopHoliday(calendarId, holiday, name) {
    vsCheck(await supabase.from('vs_shop_holidays').upsert([{ calendar_id: calendarId, holiday, name: name.trim() }]))
  },

  async deleteShopHoliday(calendarId, holiday) {
    vsCheck(await supabase.from('vs_shop_holidays').delete().eq('calendar_id', calendarId).eq('holiday', holiday))
  },

  async listBranches() {
    const { data, error } = await supabase.from('branches').select('id, name').order('name')
    if (error) throw error
    return data || []
  },

  async listVendors(includeInactive = false) {
    let query = supabase.from('vs_vendors').select('*').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveVendor({ id, ...vendor }) {
    vsCheck(id
      ? await supabase.from('vs_vendors').update(vendor).eq('id', id)
      : await supabase.from('vs_vendors').insert([vendor]))
  },

  async listVehicleModels(includeRetired = false) {
    let query = supabase.from('vs_vehicle_models').select('id, name, active').order('name')
    if (!includeRetired) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveVehicleModel({ id, ...model }) {
    const row = { ...model, ...(model.name !== undefined ? { name: model.name.trim() } : {}) }
    vsCheck(id
      ? await supabase.from('vs_vehicle_models').update(row).eq('id', id)
      : await supabase.from('vs_vehicle_models').insert([row]))
  },

  async listTypedMakeModels() {
    const { data, error } = await supabase.from('vs_vehicles').select('make_model').not('make_model', 'is', null).limit(5000)
    if (error) throw error
    return (data || []).map((r) => r.make_model)
  },

  async listWaitingReasons(includeInactive = false) {
    let query = supabase.from('vs_waiting_reasons').select('*').order('sort_order').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveWaitingReason({ id, ...reason }) {
    vsCheck(id
      ? await supabase.from('vs_waiting_reasons').update(reason).eq('id', id)
      : await supabase.from('vs_waiting_reasons').insert([reason]))
  },

  async setWaitingReason(jobCardId, reasonId, note) {
    vsCheck(await supabase.rpc('vs_set_waiting_reason', { p_job_card: jobCardId, p_reason: reasonId, p_note: note }))
  },

  async listDeviationReasons(includeInactive = false) {
    let query = supabase.from('vs_deviation_reasons').select('*').order('sort_order').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveDeviationReason({ id, ...reason }) {
    vsCheck(id
      ? await supabase.from('vs_deviation_reasons').update(reason).eq('id', id)
      : await supabase.from('vs_deviation_reasons').insert([reason]))
  },

  async explainDeviation(id, reasonId, note) {
    vsCheck(await supabase.rpc('vs_explain_deviation', { p_deviation: id, p_reason: reasonId, p_note: note }))
  },

  /** Deviations across job cards for the report, newest first (at most 1000). */
  async listDeviations({ from, to, serviceTypeId, kind, reasonId } = {}) {
    let query = supabase
      .from('vs_job_card_deviations')
      .select('*, vs_job_cards!inner(job_card_no, customer_name, service_type_id), vs_stages(name), vs_job_card_problems(description), vs_kaizen_links(kaizen_id)')
      .order('detected_at', { ascending: false })
      .limit(1000)
    if (from) query = query.gte('detected_at', from)
    if (to) query = query.lte('detected_at', `${to}T23:59:59.999Z`)
    if (serviceTypeId) query = query.eq('vs_job_cards.service_type_id', serviceTypeId)
    if (kind) query = query.eq('kind', kind)
    if (reasonId === 'none') query = query.is('reason_id', null)
    else if (reasonId) query = query.eq('reason_id', reasonId)
    const { data, error } = await query
    if (error) throw error
    return (data || []).map(({ vs_job_cards: card, vs_stages: stage, vs_job_card_problems: problem, vs_kaizen_links: links, ...d }) => ({
      ...d,
      job_card_no: card?.job_card_no ?? null,
      customer_name: card?.customer_name ?? null,
      service_type_id: card?.service_type_id ?? null,
      stage_name: stage?.name ?? null,
      problem_description: problem?.description ?? null,
      kaizen_ids: (links || []).map((l) => l.kaizen_id)
    }))
  },

  // Andon board and calls (KAN-96)
  async listBoard() {
    const { data: cards, error } = await supabase
      .from('vs_job_cards')
      .select(VS_CARD_SELECT)
      .or('status.eq.open,and(status.eq.completed,delivered_at.is.null)')
      .order('received_at')
      .limit(300)
    if (error) throw error
    if (!cards?.length) return []
    const ids = cards.map((c) => c.id)
    const [logs, problems, phases, deviations, calls, revisions, contacts, waits] = await Promise.all([
      supabase.from('vs_job_card_stage_logs').select('*').in('job_card_id', ids).order('started_at'),
      supabase.from('vs_job_card_problems').select('*').in('job_card_id', ids).order('sort_order').order('created_at'),
      supabase.from('vs_job_card_phase_log').select('*').in('job_card_id', ids).is('left_at', null),
      supabase.from('vs_job_card_deviations').select('id, job_card_id').in('job_card_id', ids).is('reason_id', null),
      supabase.from('vs_andon_calls').select('*').in('job_card_id', ids).order('raised_at'),
      supabase.from('vs_job_card_delivery_revisions').select('job_card_id, revised_at').in('job_card_id', ids),
      supabase.from('vs_customer_contacts').select('*').in('job_card_id', ids).order('contacted_at'),
      supabase.from('vs_job_card_waits').select('*').in('job_card_id', ids).is('ended_at', null)
    ])
    for (const r of [logs, problems, phases, deviations, calls, revisions, contacts, waits]) vsCheck(r)
    const by = (rows, id) => (rows.data || []).filter((r) => r.job_card_id === id)
    const latest = (rows, id, key) => by(rows, id).reduce((max, r) => (max === null || r[key] > max ? r[key] : max), null)
    return cards.map((card) => ({
      card,
      stageLogs: by(logs, card.id),
      problems: by(problems, card.id),
      phaseEntry: by(phases, card.id)[0] ?? null,
      unexplainedDeviations: by(deviations, card.id).length,
      openCalls: by(calls, card.id).filter((c) => !c.resolved_at),
      lastRevisionAt: latest(revisions, card.id, 'revised_at'),
      lastAndonAt: latest(calls, card.id, 'raised_at'),
      contacts: by(contacts, card.id),
      wait: by(waits, card.id)[0] ?? null
    }))
  },

  /** My work (KAN-121): only the signed-in technician's job cards, same shape as listBoard(), without customer details. */
  async listMyBoard() {
    const { data, error } = await supabase.rpc('vs_my_board')
    if (error) throw error
    return data || []
  },

  // Inspection by a technician (KAN-110)
  async assignInspection(jobCardId, technicianId, startIso, endIso) {
    vsCheck(await supabase.rpc('vs_assign_inspection', { p_job_card: jobCardId, p_technician: technicianId, p_start: startIso, p_end: endIso }))
  },

  // KAN-111: technician time and cost.
  async listNonProductiveReasons(includeInactive = false) {
    let query = supabase.from('vs_non_productive_reasons').select('*').order('sort_order').order('name')
    if (!includeInactive) query = query.eq('active', true)
    const { data, error } = await query
    if (error) throw error
    return data || []
  },

  async saveNonProductiveReason({ id, ...reason }) {
    vsCheck(id
      ? await supabase.from('vs_non_productive_reasons').update(reason).eq('id', id)
      : await supabase.from('vs_non_productive_reasons').insert([reason]))
  },

  /** Stage logs and activities overlapping [from, to), leave days in it, and labour shared by the work date. */
  async listTechnicianTime(from, to) {
    const day = (iso) => iso.slice(0, 10)
    const [logs, acts, leave, labour] = await Promise.all([
      supabase.from('vs_job_card_stage_logs').select('technician_id, started_at, ended_at')
        .not('technician_id', 'is', null).lt('started_at', to).or(`ended_at.is.null,ended_at.gte.${from}`).limit(20000),
      supabase.from('vs_technician_activities').select('*')
        .lt('started_at', to).or(`ended_at.is.null,ended_at.gte.${from}`).limit(20000),
      supabase.from('vs_technician_leave').select('id, technician_id, day, portion, note').gte('day', day(from)).lte('day', day(to)),
      supabase.rpc('vs_technician_labour', { p_from: from, p_to: to })
    ])
    for (const r of [logs, acts, leave, labour]) if (r.error) throw r.error
    return {
      logs: logs.data || [],
      activities: acts.data || [],
      leave: leave.data || [],
      labour: (labour.data || []).map((l) => ({ ...l, hours: Number(l.hours), amount: l.amount === null ? null : Number(l.amount) }))
    }
  },

  async listTechnicianCosts() {
    const { data, error } = await supabase.from('vs_technician_costs').select('id, technician_id, monthly_cost, effective_from, note, set_at').order('effective_from')
    if (error) throw error
    return (data || []).map((c) => ({ ...c, monthly_cost: Number(c.monthly_cost) }))
  },

  async saveTechnicianCost(cost) {
    const { data: { user } } = await supabase.auth.getUser()
    vsCheck(await supabase.from('vs_technician_costs').insert([{ ...cost, set_by: user?.id }]))
  },

  async recordLeave(leave) {
    const { data: { user } } = await supabase.auth.getUser()
    vsCheck(await supabase.from('vs_technician_leave').insert([{ ...leave, set_by: user?.id }]))
  },

  async removeLeave(id) {
    vsCheck(await supabase.from('vs_technician_leave').delete().eq('id', id))
  },

  async startMyActivity(reasonId, note) {
    const { data, error } = await supabase.rpc('vs_start_my_activity', { p_reason: reasonId, p_note: note })
    if (error) throw error
    return data
  },

  async stopActivity(id) {
    vsCheck(await supabase.rpc('vs_stop_activity', { p_activity: id }))
  },

  async startMyInspection(jobCardId) {
    vsCheck(await supabase.rpc('vs_start_my_inspection', { p_job_card: jobCardId }))
  },

  async answerMyCheck(checkId, result, notes, photoPath = null) {
    vsCheck(await supabase.rpc('vs_answer_my_check', { p_check: checkId, p_result: result, p_notes: notes, ...(photoPath ? { p_photo: photoPath } : {}) }))
  },

  // KAN-125: finish a started check action (e.g. charging), also after the inspection.
  async finishMyAction(checkId, done, notes) {
    vsCheck(await supabase.rpc('vs_finish_my_action', { p_check: checkId, p_done: done, p_notes: notes }))
  },

  async listMyPendingActions(technicianId) {
    const r = await supabase
      .from('vs_job_card_checks')
      .select('*, card:vs_job_cards!inner(id, job_card_no, status)')
      .eq('result', 'action_pending')
      .eq('technician_id', technicianId)
      .eq('card.status', 'open')
      .order('checked_at')
    vsCheck(r)
    return (r.data || []).map(({ card, ...check }) => ({ check, card: { id: card.id, job_card_no: card.job_card_no } }))
  },

  async finishMyInspection(jobCardId) {
    vsCheck(await supabase.rpc('vs_finish_my_inspection', { p_job_card: jobCardId }))
  },

  async listChecks(jobCardId) {
    const r = await supabase.from('vs_job_card_checks').select('*').eq('job_card_id', jobCardId).order('sort_order').order('created_at')
    vsCheck(r)
    return r.data || []
  },

  // My work (KAN-106): a technician records their own work; the database checks the problem is theirs.
  async myTechnicianId() {
    const { data, error } = await supabase.rpc('vs_my_technician_id')
    if (error) throw error
    return data || null
  },

  async startMyStage(problemId, stageId) {
    vsCheck(await supabase.rpc('vs_start_my_stage', { p_problem: problemId, p_stage: stageId }))
  },

  async finishMyStage(logId) {
    vsCheck(await supabase.rpc('vs_finish_my_stage', { p_log: logId }))
  },

  async setMyProblemStatus(problemId, status) {
    vsCheck(await supabase.rpc('vs_set_my_problem_status', { p_problem: problemId, p_status: status }))
  },

  /** Logins to link to technicians (admins only; empty for others). */
  async listLogins() {
    const { data, error } = await supabase.rpc('admin_get_all_users')
    if (error) throw error
    return (data || []).map((u) => ({ id: u.user_id, email: u.email, full_name: u.full_name || null }))
  },

  async raiseAndon(jobCardId, problemId, reasonId, note) {
    vsCheck(await supabase.rpc('vs_raise_andon', { p_job_card: jobCardId, p_problem: problemId, p_reason: reasonId, p_note: note }))
  },

  async acknowledgeAndon(id) {
    vsCheck(await supabase.rpc('vs_acknowledge_andon', { p_call: id }))
  },

  async resolveAndon(id, resolution) {
    vsCheck(await supabase.rpc('vs_resolve_andon', { p_call: id, p_resolution: resolution }))
  },

  /** Andon calls raised in the period, newest first (at most 1000). */
  async listAndonCalls({ from, to, serviceTypeId } = {}) {
    let query = supabase
      .from('vs_andon_calls')
      .select('*, vs_job_cards!inner(job_card_no, service_type_id)')
      .order('raised_at', { ascending: false })
      .limit(1000)
    if (from) query = query.gte('raised_at', from)
    if (to) query = query.lte('raised_at', `${to}T23:59:59.999Z`)
    if (serviceTypeId) query = query.eq('vs_job_cards.service_type_id', serviceTypeId)
    const { data, error } = await query
    if (error) throw error
    return (data || []).map(({ vs_job_cards: card, ...c }) => ({ ...c, job_card_no: card?.job_card_no ?? null, service_type_id: card?.service_type_id ?? null }))
  },

  // Problem solving (KAN-97)
  async listKaizens() {
    const { data, error } = await supabase
      .from('vs_kaizens')
      .select('*, vs_kaizen_countermeasures(*), vs_kaizen_links(id)')
      .order('kaizen_no', { ascending: false })
      .limit(500)
    if (error) throw error
    return (data || []).map(kaizenFromRow)
  },

  async getKaizen(id) {
    const [kaizen, links] = await Promise.all([
      supabase.from('vs_kaizens').select('*, vs_kaizen_countermeasures(*), vs_kaizen_links(id)').eq('id', id).single(),
      supabase
        .from('vs_kaizen_links')
        .select('id, vs_job_card_deviations(*, vs_job_cards(job_card_no, customer_name)), vs_andon_calls(*, vs_job_cards(job_card_no, customer_name)), vs_job_card_problems(id, description, job_card_id, vs_job_cards(job_card_no, customer_name))')
        .eq('kaizen_id', id)
        .order('created_at')
    ])
    vsCheck(kaizen)
    vsCheck(links)
    const flat = (row) => {
      if (!row) return null
      const { vs_job_cards: card, ...rest } = row
      return { ...rest, job_card_no: card?.job_card_no ?? null, customer_name: card?.customer_name ?? null }
    }
    return {
      kaizen: kaizenFromRow(kaizen.data),
      links: (links.data || []).map((l) => ({ id: l.id, deviation: flat(l.vs_job_card_deviations), andonCall: flat(l.vs_andon_calls), problem: flat(l.vs_job_card_problems) }))
    }
  },

  async saveKaizen({ id, ...fields }) {
    if (fields.whys) fields.whys = fields.whys.map((w) => w.trim()).filter(Boolean)
    if (id) {
      vsCheck(await supabase.from('vs_kaizens').update(fields).eq('id', id))
      return id
    }
    const { data, error } = await supabase.from('vs_kaizens').insert(fields).select('id').single()
    if (error) throw error
    return data.id
  },

  async setKaizenClosed(id, closed, closeNote = null) {
    const changes = closed ? { closed_at: new Date().toISOString(), close_note: closeNote } : { closed_at: null }
    vsCheck(await supabase.from('vs_kaizens').update(changes).eq('id', id))
  },

  async saveCountermeasure({ id, ...fields }) {
    if (id) vsCheck(await supabase.from('vs_kaizen_countermeasures').update(fields).eq('id', id))
    else vsCheck(await supabase.from('vs_kaizen_countermeasures').insert(fields))
  },

  async deleteCountermeasure(id) {
    vsCheck(await supabase.from('vs_kaizen_countermeasures').delete().eq('id', id))
  },

  async linkToKaizen(kaizenId, { deviationIds = [], andonCallIds = [] } = {}) {
    const { data, error } = await supabase.from('vs_kaizen_links').select('deviation_id, andon_call_id').eq('kaizen_id', kaizenId)
    if (error) throw error
    const have = new Set((data || []).flatMap((l) => [l.deviation_id, l.andon_call_id]).filter(Boolean))
    const rows = [
      ...deviationIds.filter((d) => !have.has(d)).map((d) => ({ kaizen_id: kaizenId, deviation_id: d })),
      ...andonCallIds.filter((a) => !have.has(a)).map((a) => ({ kaizen_id: kaizenId, andon_call_id: a }))
    ]
    if (rows.length) vsCheck(await supabase.from('vs_kaizen_links').insert(rows))
  },

  async unlinkFromKaizen(linkId) {
    vsCheck(await supabase.from('vs_kaizen_links').delete().eq('id', linkId))
  },

  async findJobCardIssues(jobCardNo) {
    const { data: card, error } = await supabase
      .from('vs_job_cards')
      .select('id, job_card_no, customer_name')
      .ilike('job_card_no', jobCardNo.trim())
      .maybeSingle()
    if (error) throw error
    if (!card) return null
    const [deviations, calls] = await Promise.all([
      supabase.from('vs_job_card_deviations').select('*').eq('job_card_id', card.id).order('detected_at'),
      supabase.from('vs_andon_calls').select('*').eq('job_card_id', card.id).order('raised_at')
    ])
    vsCheck(deviations)
    vsCheck(calls)
    return { card, deviations: deviations.data || [], andonCalls: calls.data || [] }
  },

  // Customer measures (KAN-98)
  async listDelivered({ from, to, serviceTypeId } = {}) {
    let query = supabase
      .from('vs_job_cards')
      .select('id, job_card_no, service_type_id, branch_id, status, customer_name, received_at, expected_delivery_at, firm_delivery_at, revised_delivery_at, delivered_at')
      .not('delivered_at', 'is', null)
      .order('delivered_at', { ascending: false })
      .limit(1000)
    if (from) query = query.gte('delivered_at', from)
    if (to) query = query.lte('delivered_at', `${to}T23:59:59.999Z`)
    if (serviceTypeId) query = query.eq('service_type_id', serviceTypeId)
    const { data: cards, error } = await query
    if (error) throw error
    if (!cards?.length) return []
    // In chunks, to keep request URLs short.
    const ids = cards.map((c) => c.id)
    const logs = []
    const phases = []
    const contacts = []
    const waits = []
    const qcs = []
    const probs = []
    for (let i = 0; i < ids.length; i += 150) {
      const chunk = ids.slice(i, i + 150)
      const [l, p, c, w, q, pr] = await Promise.all([
        supabase.from('vs_job_card_stage_logs').select('job_card_id, started_at, ended_at').in('job_card_id', chunk),
        supabase.from('vs_job_card_phase_log').select('job_card_id, phase, entered_at, left_at').in('job_card_id', chunk),
        supabase.from('vs_customer_contacts').select('job_card_id, contacted_at, reached').in('job_card_id', chunk),
        supabase.from('vs_job_card_waits').select('*').in('job_card_id', chunk),
        supabase.from('vs_job_card_quality_checks').select('*, items:vs_job_card_quality_check_items(*)').in('job_card_id', chunk),
        supabase.from('vs_job_card_problems').select('id, job_card_id, technician_id, problem_type_id, approval').in('job_card_id', chunk)
      ])
      vsCheck(q)
      vsCheck(pr)
      qcs.push(...(q.data || []))
      probs.push(...(pr.data || []))
      vsCheck(w)
      waits.push(...(w.data || []))
      vsCheck(l)
      vsCheck(p)
      vsCheck(c)
      logs.push(...(l.data || []))
      phases.push(...(p.data || []))
      contacts.push(...(c.data || []))
    }
    // KAN-102: delivered problems that came back (confirmed comebacks point at them).
    const cameBack = new Set()
    const probIds = probs.map((p) => p.id)
    for (let i = 0; i < probIds.length; i += 150) {
      const r = await supabase
        .from('vs_job_card_problems')
        .select('comeback_of_problem_id')
        .eq('comeback_state', 'confirmed')
        .in('comeback_of_problem_id', probIds.slice(i, i + 150))
      vsCheck(r)
      for (const row of r.data || []) cameBack.add(row.comeback_of_problem_id)
    }
    return cards.map((card) => ({
      card,
      stageLogs: logs.filter((l) => l.job_card_id === card.id),
      phaseLog: phases.filter((p) => p.job_card_id === card.id),
      contacts: contacts.filter((c) => c.job_card_id === card.id),
      waits: waits.filter((w) => w.job_card_id === card.id),
      qualityChecks: qcs.filter((q) => q.job_card_id === card.id),
      cameBack: probs.filter((p) => p.job_card_id === card.id && cameBack.has(p.id)).map((p) => p.id),
      problems: probs.filter((p) => p.job_card_id === card.id)
    }))
  },

  async logCustomerContact(jobCardId, channel, reached, note) {
    vsCheck(await supabase.rpc('vs_log_customer_contact', { p_job_card: jobCardId, p_channel: channel, p_reached: reached, p_note: note }))
  }
}

// KAN-139: sales price calculator (sp_ tables, migration 20261215090000_price_calculator).
// One price per Wh for LFP and for NMC (KAN-140), the same for every dealer; read from the database each time,
// so the whole sales team sees the admin's latest prices.
const spData = ({ data, error }) => {
  if (error) throw error
  return data
}

export const priceCalculator = {
  /** canUse: price calculator (Sales, admin); canManage: change rates and packs (admin). */
  async getAccess() {
    const check = async (permission) => {
      const { data, error } = await supabase.rpc('sp_can', { p_permission: permission })
      if (error) {
        console.error(`Error checking ${permission}:`, error)
        return false
      }
      return Boolean(data)
    }
    // KAN-167: admin_sales = all leads, assigning, team views, targets, plan approval (not prices: manage_prices)
    const [canUse, canManage, canAdmin] = await Promise.all([check('use_price_calculator'), check('manage_prices'), check('admin_sales')])
    return { canUse: canUse || canManage || canAdmin, canManage, canAdmin }
  },

  async listPacks() {
    return spData(await supabase.from('sp_packs').select('id, chemistry, voltage_v, capacity_ah, active').order('chemistry').order('voltage_v').order('capacity_ah')) || []
  },

  /** KAN-232: GST % per chemistry (the price per Wh is per warranty option). */
  async listGst() {
    return spData(await supabase.from('sp_rates').select('chemistry, gst_pct, updated_at')) || []
  },

  /**
   * KAN-232: warranty options (retired ones too), each with its price per Wh and GST % per chemistry.
   * KAN-272: and the packs hidden for that option.
   */
  async listWarranties() {
    const [rows, gst, hidden] = await Promise.all([
      supabase.from('sp_warranties').select('id, name, months, terms, is_default, active, seq, sp_warranty_rates(chemistry, rate_per_wh, updated_at)').order('seq').order('name'),
      priceCalculator.listGst(),
      supabase.from('sp_warranty_hidden_packs').select('warranty_id, pack_id')
    ])
    // PGRST205 or 42P01: the KAN-272 table is not in this database yet, so nothing is hidden per warranty
    const hiddenPacks = ['PGRST205', '42P01'].includes(hidden.error?.code) ? [] : spData(hidden) || []
    return (spData(rows) || []).map(({ sp_warranty_rates: r, ...w }) => ({
      ...w,
      rates: warrantyRates(r || [], gst),
      hidden_pack_ids: hiddenPacks.filter((h) => h.warranty_id === w.id).map((h) => h.pack_id)
    }))
  },

  /** Prices of the default warranty option (Price calculator, pipeline estimates, orders without a warranty). */
  async listRates() {
    const all = await priceCalculator.listWarranties()
    return defaultWarranty(all)?.rates ?? []
  },

  async savePack(pack) {
    const row = { chemistry: pack.chemistry, voltage_v: pack.voltage_v, capacity_ah: pack.capacity_ah, active: pack.active }
    if (pack.id) return spData(await supabase.from('sp_packs').update(row).eq('id', pack.id).select().single())
    return spData(await supabase.from('sp_packs').insert(row).select().single())
  },

  /** KAN-272: hide a pack for one warranty option only, or sell it with that option again. */
  async setPackOffered(warrantyId, packId, offered) {
    const table = supabase.from('sp_warranty_hidden_packs')
    if (offered) spData(await table.delete().eq('warranty_id', warrantyId).eq('pack_id', packId))
    else spData(await table.upsert({ warranty_id: warrantyId, pack_id: packId }, { onConflict: 'warranty_id,pack_id', ignoreDuplicates: true }))
  },

  /** A chemistry's GST %. Every change goes into the history. */
  async setGst(chemistry, gstPct) {
    return spData(await supabase.from('sp_rates').upsert({ chemistry, gst_pct: gstPct }, { onConflict: 'chemistry' }).select().single())
  },

  /** KAN-232: a warranty option's price per Wh (before GST) for a chemistry; null removes it. Kept in the history. */
  async setWarrantyRate(warrantyId, chemistry, ratePerWh) {
    if (ratePerWh === null) {
      spData(await supabase.from('sp_warranty_rates').delete().eq('warranty_id', warrantyId).eq('chemistry', chemistry))
      return null
    }
    return spData(await supabase.from('sp_warranty_rates').upsert({ warranty_id: warrantyId, chemistry, rate_per_wh: ratePerWh }, { onConflict: 'warranty_id,chemistry' }).select().single())
  },

  /** KAN-232: add or change a warranty option (name, months, terms, order, in use). */
  async saveWarranty(w) {
    const row = { name: w.name, months: w.months, terms: w.terms, ...(w.seq !== undefined ? { seq: w.seq } : {}), ...(w.active !== undefined ? { active: w.active } : {}) }
    if (w.id) return spData(await supabase.from('sp_warranties').update(row).eq('id', w.id).select().single())
    return spData(await supabase.from('sp_warranties').insert(row).select().single())
  },

  async setDefaultWarranty(id) {
    spData(await supabase.rpc('sp_set_default_warranty', { p_warranty_id: id }))
  },

  async listRateHistory(limit = 200) {
    return spData(
      await supabase
        .from('sp_rate_history')
        .select('id, chemistry, warranty_id, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by, changed_at')
        .order('changed_at', { ascending: false })
        .limit(limit)
    ) || []
  }
}

// KAN-141: sales leads (sp_leads, sp_lead_packs; migration 20261215120000_sales_leads). Row-level security
// shows a salesperson only their own leads; the admin sees everyone's.
// KAN-144: type, stage, expected close and the need lines (V, Ah, quantity) come with each lead.
const NEED_COLUMNS = 'id, lead_id, voltage_v, capacity_ah, quantity, chemistry, use_for, pack_id, created_at'
const LEAD_COLUMNS = `id, owner_id, name, company, phone, location, latitude, longitude, map_link, created_at, updated_at, assigned_by, assigned_at, lead_type, stage, lost_reason, expected_close, stage_changed_at, source, source_note, enquiry_for, enquiry_note, sp_lead_packs(pack_id), sp_lead_needs(${NEED_COLUMNS})`
const numOrNull = (v) => (v === null || v === undefined ? null : Number(v))
const toPriceList = (p) => ({ ...p, value_excl_gst: numOrNull(p.value_excl_gst), value_with_gst: numOrNull(p.value_with_gst), kwh: numOrNull(p.kwh) })
const toNeed = (n) => ({ ...n, voltage_v: Number(n.voltage_v), capacity_ah: Number(n.capacity_ah), quantity: Number(n.quantity) })
const toLead = (row) => {
  const { sp_lead_packs: chosen, sp_lead_needs: needs, ...lead } = row
  return {
    ...lead,
    pack_ids: (chosen || []).map((c) => c.pack_id),
    needs: (needs || []).map(toNeed).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
  }
}

export const salesLeads = {
  listPacks: priceCalculator.listPacks,
  // KAN-266: list filter - leads without a goal this month or a next activity
  listPlannedActivities: (...a) => salesActivities.listPlannedActivities(...a),
  listRates: priceCalculator.listRates,
  // KAN-147: activities and challenges on the lead page (salesActivities is defined further down)
  listLeadActivities: (...a) => salesActivities.listLeadActivities(...a),
  listLeadReschedules: (...a) => salesActivities.listLeadReschedules(...a),
  addActivities: (...a) => salesActivities.addActivities(...a),
  closeActivity: (...a) => salesActivities.closeActivity(...a),
  rescheduleActivity: (...a) => salesActivities.rescheduleActivity(...a),
  removeActivity: (...a) => salesActivities.removeActivity(...a),
  sendLeadComment: (...a) => salesActivities.sendLeadComment(...a),
  listChallenges: (...a) => salesActivities.listChallenges(...a),
  addChallenge: (...a) => salesActivities.addChallenge(...a),
  updateChallenge: (...a) => salesActivities.updateChallenge(...a),
  removeChallenge: (...a) => salesActivities.removeChallenge(...a),
  listGoals: (...a) => salesGoals.listGoals(...a),
  // KAN-260: the month's goal on the lead page (same goals and plans as Plan my month)
  listPlans: (...a) => salesGoals.listPlans(...a),
  ensurePlan: (...a) => salesGoals.ensurePlan(...a),
  addGoal: (...a) => salesGoals.addGoal(...a),
  updateGoal: (...a) => salesGoals.updateGoal(...a),

  async listLeads() {
    return (spData(await supabase.from('sp_leads').select(LEAD_COLUMNS).order('updated_at', { ascending: false })) || []).map(toLead)
  },

  async addLead(lead) {
    return toLead(spData(await supabase.from('sp_leads').insert(lead).select(LEAD_COLUMNS).single()))
  },

  /** Add many leads at once (upload); all or none. Returns how many were added. */
  async addLeads(leads) {
    if (!leads.length) return 0
    const rows = spData(await supabase.from('sp_leads').insert(leads).select('id')) || []
    return rows.length
  },

  async updateLead(id, lead) {
    return toLead(spData(await supabase.from('sp_leads').update(lead).eq('id', id).select(LEAD_COLUMNS).single()))
  },

  async deleteLead(id) {
    spData(await supabase.from('sp_leads').delete().eq('id', id))
  },

  async addLeadPack(leadId, packId) {
    spData(await supabase.from('sp_lead_packs').upsert({ lead_id: leadId, pack_id: packId }, { onConflict: 'lead_id,pack_id', ignoreDuplicates: true }))
  },

  async removeLeadPack(leadId, packId) {
    spData(await supabase.from('sp_lead_packs').delete().eq('lead_id', leadId).eq('pack_id', packId))
  },

  /** KAN-144: type (end customer / dealer), stage, lost reason, expected close month. The database logs stage changes. */
  async setLeadStatus(id, status) {
    return toLead(spData(await supabase.from('sp_leads').update(status).eq('id', id).select(LEAD_COLUMNS).single()))
  },

  /** KAN-144: add what the customer asks for (V, Ah, quantity, chemistry, use). */
  async addNeed(leadId, need) {
    return toNeed(spData(await supabase.from('sp_lead_needs').insert({ ...need, lead_id: leadId }).select(NEED_COLUMNS).single()))
  },

  /** Change a need line: its values, or the pack of ours matched to it (pack_id null = none). */
  async updateNeed(id, change) {
    return toNeed(spData(await supabase.from('sp_lead_needs').update(change).eq('id', id).select(NEED_COLUMNS).single()))
  },

  async removeNeed(id) {
    spData(await supabase.from('sp_lead_needs').delete().eq('id', id))
  },

  /** Chance of closing per stage (the admin may change them). */
  async listStageChances() {
    return (spData(await supabase.from('sp_stage_chances').select('stage, chance_pct, updated_at')) || []).map((c) => ({ ...c, chance_pct: Number(c.chance_pct) }))
  },

  /** Admin: set a stage's chance of closing (0 to 100 %). */
  async setStageChance(stage, chancePct) {
    spData(await supabase.from('sp_stage_chances').update({ chance_pct: chancePct }).eq('stage', stage).select('stage').single())
  },

  // KAN-145: orders on a lead (salesTargets below; spread here so the lead page has them)
  listLeadOrders: (...a) => salesTargets.listLeadOrders(...a),
  placeOrder: (...a) => salesTargets.placeOrder(...a),
  updateOrder: (...a) => salesTargets.updateOrder(...a),
  validateOrder: (...a) => salesTargets.validateOrder(...a),
  deleteOrder: (...a) => salesTargets.deleteOrder(...a),

  /** Stages a lead went through, oldest first. */
  async listStageLog(leadId) {
    return spData(await supabase.from('sp_lead_stage_log').select('id, from_stage, to_stage, lost_reason, changed_by, changed_at').eq('lead_id', leadId).order('changed_at')) || []
  },

  /** Price lists shared or downloaded (KAN-143), newest first: own leads' (admin: all). */
  async listPriceLists(limit = 500) {
    return (spData(await supabase.from('sp_price_lists').select('*').order('made_at', { ascending: false }).limit(limit)) || []).map(toPriceList)
  },

  /** KAN-233: price lists dated in [from, to) for the value quoted (own leads'; admin: all). */
  async listPriceListsBetween(from, to) {
    return (spData(await supabase.from('sp_price_lists').select('*').gte('list_date', from).lt('list_date', to).order('made_at', { ascending: false })) || []).map(toPriceList)
  },

  /** KAN-233: the price lists orders were placed from. */
  async listOrderedPriceListIds() {
    const rows = spData(await supabase.from('sp_orders').select('price_list_id').not('price_list_id', 'is', null)) || []
    return rows.map((r) => r.price_list_id)
  },

  listWarranties: (...a) => priceCalculator.listWarranties(...a),

  /** Record a price list just shared or downloaded against its lead. */
  async addPriceList(row) {
    return toPriceList(spData(await supabase.from('sp_price_lists').insert(row).select('*').single()))
  },

  /** Admin: give leads to another salesperson (the database checks they have Sales access). */
  async assignLeads(ids, ownerId) {
    if (!ids.length) return 0
    const rows = spData(await supabase.from('sp_leads').update({ owner_id: ownerId }).in('id', ids).select('id')) || []
    return rows.length
  },

  /** Admin: who leads can be assigned to (Sales role or admin); empty for others. */
  async listSalespeople() {
    return spData(await supabase.rpc('sp_salespeople')) || []
  },

  /** Admin: names of the salespeople who own leads (empty for others). */
  async listOwnerNames() {
    const { data, error } = await supabase.rpc('admin_get_all_users')
    if (error) return {}
    return Object.fromEntries((data || []).map((u) => [u.user_id, u.full_name || u.email || 'Unknown']))
  }
}

// KAN-145: monthly targets (sp_targets, admin) and orders on leads (sp_orders, sp_order_lines; placed through
// sp_place_order, which works out kWh and the price-list value). Row-level security: a salesperson sees their
// own targets and the orders of their leads or credited to them; the admin sees all.
const ORDER_COLUMNS = 'id, lead_id, owner_id, order_date, value_excl_gst, list_value, kwh, is_repeat, note, delivered_on, paid_on, validation, validation_note, validated_at, created_at, price_list_id, warranty_id, warranty_name, sp_order_lines(id, pack_id, chemistry, voltage_v, capacity_ah, quantity, list_unit_price)'
const toOrder = (row, names) => {
  const { sp_order_lines: lines, ...o } = row
  return {
    ...o,
    value_excl_gst: Number(o.value_excl_gst),
    list_value: o.list_value === null ? null : Number(o.list_value),
    kwh: Number(o.kwh),
    lines: (lines || []).map((l) => ({ ...l, voltage_v: Number(l.voltage_v), capacity_ah: Number(l.capacity_ah), quantity: Number(l.quantity), list_unit_price: l.list_unit_price === null ? null : Number(l.list_unit_price) })),
    lead_name: names.get(o.lead_id) ?? null
  }
}
const leadNames = async (ids) => {
  if (!ids.length) return new Map()
  const rows = spData(await supabase.from('sp_leads').select('id, name').in('id', [...new Set(ids)])) || []
  return new Map(rows.map((r) => [r.id, r.name]))
}
const toTarget = (t) => ({ ...t, kwh_target: Number(t.kwh_target), revenue_target: Number(t.revenue_target), lfp_kwh: t.lfp_kwh === null ? null : Number(t.lfp_kwh), nmc_kwh: t.nmc_kwh === null ? null : Number(t.nmc_kwh) })

export const salesTargets = {
  listPacks: priceCalculator.listPacks,
  listRates: priceCalculator.listRates,
  listWarranties: (...a) => priceCalculator.listWarranties(...a),
  listSalespeople: salesLeads.listSalespeople,

  /** Targets of a month (own; admin: everyone's). */
  async listTargets(month) {
    return (spData(await supabase.from('sp_targets').select('owner_id, month, kwh_target, revenue_target, lfp_kwh, nmc_kwh, updated_at, updated_by').eq('month', month)) || []).map(toTarget)
  },

  /** Admin: set a salesperson's target for a month (every change is kept). */
  async setTarget(row) {
    return toTarget(spData(await supabase.from('sp_targets').upsert(row, { onConflict: 'owner_id,month' }).select().single()))
  },

  /** Orders dated from `from` up to (not including) `to`; null = no limit. Newest first. */
  async listOrders(from, to) {
    let q = supabase.from('sp_orders').select(ORDER_COLUMNS).order('order_date', { ascending: false }).order('created_at', { ascending: false })
    if (from) q = q.gte('order_date', from)
    if (to) q = q.lt('order_date', to)
    const rows = spData(await q) || []
    const names = await leadNames(rows.map((r) => r.lead_id))
    return rows.map((r) => toOrder(r, names))
  },

  /** Admin: orders whose value is not validated yet (any month), oldest first. */
  async listOrdersToValidate() {
    const rows = spData(await supabase.from('sp_orders').select(ORDER_COLUMNS).neq('validation', 'validated').order('order_date')) || []
    const names = await leadNames(rows.map((r) => r.lead_id))
    return rows.map((r) => toOrder(r, names))
  },

  async listLeadOrders(leadId) {
    const rows = spData(await supabase.from('sp_orders').select(ORDER_COLUMNS).eq('lead_id', leadId).order('order_date', { ascending: false })) || []
    const names = await leadNames([leadId])
    return rows.map((r) => toOrder(r, names))
  },

  /** Place an order on a lead; the database works out kWh and the price-list value. Returns the order. */
  async placeOrder(leadId, order) {
    const id = spData(await supabase.rpc('sp_place_order', { p_lead_id: leadId, p_order_date: order.order_date, p_value: order.value, p_note: order.note, p_lines: order.lines, p_warranty_id: order.warranty_id ?? null, p_price_list_id: order.price_list_id ?? null }))
    const row = spData(await supabase.from('sp_orders').select(ORDER_COLUMNS).eq('id', id).single())
    return toOrder(row, await leadNames([leadId]))
  },

  /** Change an order's value, date, note, delivered or paid date (a changed value goes back to the admin). */
  async updateOrder(id, change) {
    const row = spData(await supabase.from('sp_orders').update(change).eq('id', id).select(ORDER_COLUMNS).single())
    return toOrder(row, await leadNames([row.lead_id]))
  },

  /** Admin: validated, needs discussion (note required), or back to pending. */
  async validateOrder(id, validation, note) {
    const row = spData(await supabase.from('sp_orders').update({ validation, validation_note: note || null }).eq('id', id).select(ORDER_COLUMNS).single())
    return toOrder(row, await leadNames([row.lead_id]))
  },

  /** Delete an order not yet validated (admin: any). */
  async deleteOrder(id) {
    const rows = spData(await supabase.from('sp_orders').delete().eq('id', id).select('id')) || []
    if (!rows.length) throw new Error('This order is validated; only the admin can delete it.')
  }
}

// KAN-146: "Plan my month": goal plans per salesperson and month (sp_goal_plans), goals on own leads (sp_goals),
// the record of submit / approve / send back / reopen (sp_goal_plan_events). Row-level security: own; admin all.
const toGoal = (g) => ({ ...g, goal_kwh: Number(g.goal_kwh), goal_revenue: Number(g.goal_revenue) })

export const salesGoals = {
  listPacks: priceCalculator.listPacks,
  listRates: priceCalculator.listRates,
  listLeads: salesLeads.listLeads,
  listStageChances: salesLeads.listStageChances,
  listSalespeople: salesLeads.listSalespeople,
  listTargets: (...a) => salesTargets.listTargets(...a),
  listOrders: (...a) => salesTargets.listOrders(...a),
  // KAN-147: next activity per goal
  listPlannedActivities: (...a) => salesActivities.listPlannedActivities(...a),
  addActivities: (...a) => salesActivities.addActivities(...a),
  closeActivity: (...a) => salesActivities.closeActivity(...a),
  rescheduleActivity: (...a) => salesActivities.rescheduleActivity(...a),
  removeActivity: (...a) => salesActivities.removeActivity(...a),

  // KAN-263: the goal's price follows the warranty
  listWarranties: (...a) => priceCalculator.listWarranties(...a),

  async listPlans(month) {
    return spData(await supabase.from('sp_goal_plans').select('owner_id, month, status, admin_comment, submitted_at, decided_by, decided_at, updated_at').eq('month', month)) || []
  },

  async listGoals(month) {
    return (spData(await supabase.from('sp_goals').select('id, owner_id, month, lead_id, goal_kwh, goal_revenue, close_by, note, lines, warranty_id, warranty_name').eq('month', month).order('close_by')) || []).map(toGoal)
  },

  async listPlanEvents(month) {
    return (spData(await supabase.from('sp_goal_plan_events').select('*').eq('month', month).order('changed_at', { ascending: false })) || []).map((e) => ({ ...e, goal_kwh: Number(e.goal_kwh) }))
  },

  /** Make sure the signed-in salesperson has a (draft) plan for the month; returns it. */
  async ensurePlan(month) {
    spData(await supabase.from('sp_goal_plans').upsert({ month }, { onConflict: 'owner_id,month', ignoreDuplicates: true }))
    const { data: { user } } = await supabase.auth.getUser()
    return spData(await supabase.from('sp_goal_plans').select('owner_id, month, status, admin_comment, submitted_at, decided_by, decided_at, updated_at').eq('month', month).eq('owner_id', user.id).single())
  },

  async addGoal(row) {
    return toGoal(spData(await supabase.from('sp_goals').insert(row).select().single()))
  },

  async updateGoal(id, change) {
    return toGoal(spData(await supabase.from('sp_goals').update(change).eq('id', id).select().single()))
  },

  async removeGoal(id) {
    spData(await supabase.from('sp_goals').delete().eq('id', id))
  },

  /** Submit / reopen (salesperson) or approve / send back with a comment (admin). */
  async setPlanStatus(ownerId, month, status, comment) {
    const change = comment === undefined ? { status } : { status, admin_comment: comment }
    return spData(await supabase.from('sp_goal_plans').update(change).eq('owner_id', ownerId).eq('month', month).select().single())
  }
}

// KAN-147: activities toward goals (sp_activities, moves kept in sp_activity_reschedules), challenges raised to the
// admin (sp_challenges). Row-level security: own; admin reads all and replies to challenges.
const ACTIVITY_COLUMNS = 'id, owner_id, lead_id, goal_id, kind, title, due_on, status, outcome, closed_at, reschedules, created_at, sent_by, comment'
const CHALLENGE_COLUMNS = 'id, owner_id, lead_id, kind, detail, raised, raised_at, admin_reply, replied_at, status, resolved_at, created_at'

const withLeads = async (rows) => {
  if (!rows.length) return rows
  const leads = spData(await supabase.from('sp_leads').select('id, name, phone').in('id', [...new Set(rows.map((r) => r.lead_id))])) || []
  const byId = new Map(leads.map((l) => [l.id, l]))
  return rows.map((r) => ({ ...r, lead_name: byId.get(r.lead_id)?.name ?? null, lead_phone: byId.get(r.lead_id)?.phone ?? null }))
}

export const salesActivities = {
  listLeads: salesLeads.listLeads,
  // KAN-265: the daily meeting on Today (admin)
  listTargets: (...a) => salesTargets.listTargets(...a),
  listPlans: (...a) => salesGoals.listPlans(...a),
  listSalespeople: salesLeads.listSalespeople,
  listGoals: (...a) => salesGoals.listGoals(...a),
  listOrders: (...a) => salesTargets.listOrders(...a),

  /** Every planned activity visible (own; admin all), with lead name and phone. */
  async listPlannedActivities() {
    return withLeads(spData(await supabase.from('sp_activities').select(ACTIVITY_COLUMNS).eq('status', 'planned').order('due_on')) || [])
  },

  async listLeadActivities(leadId) {
    return spData(await supabase.from('sp_activities').select(ACTIVITY_COLUMNS).eq('lead_id', leadId).order('due_on', { ascending: false })) || []
  },

  async listLeadReschedules(leadId) {
    const ids = (spData(await supabase.from('sp_activities').select('id').eq('lead_id', leadId)) || []).map((r) => r.id)
    if (!ids.length) return []
    return spData(await supabase.from('sp_activity_reschedules').select('id, activity_id, old_due_on, new_due_on, reason, changed_at').in('activity_id', ids).order('changed_at', { ascending: false })) || []
  },

  async addActivities(rows) {
    return withLeads(spData(await supabase.from('sp_activities').insert(rows).select(ACTIVITY_COLUMNS)) || [])
  },

  /** Done (outcome) or cancelled (reason). */
  async closeActivity(id, status, outcome) {
    return (await withLeads([spData(await supabase.from('sp_activities').update({ status, outcome }).eq('id', id).select(ACTIVITY_COLUMNS).single())]))[0]
  },

  async rescheduleActivity(id, dueOn, reason) {
    spData(await supabase.rpc('sp_reschedule_activity', { p_id: id, p_due_on: dueOn, p_reason: reason }))
    return (await withLeads([spData(await supabase.from('sp_activities').select(ACTIVITY_COLUMNS).eq('id', id).single())]))[0]
  },

  async removeActivity(id) {
    spData(await supabase.from('sp_activities').delete().eq('id', id))
  },

  /** KAN-262: the sales admin's comment on a lead becomes its salesperson's activity due today. */
  async sendLeadComment(leadId, comment) {
    const id = spData(await supabase.rpc('sp_send_lead_comment', { p_lead_id: leadId, p_comment: comment }))
    return spData(await supabase.from('sp_activities').select(ACTIVITY_COLUMNS).eq('id', id).single())
  },

  /** Open challenges (own; admin all), or every challenge of one lead. */
  async listChallenges(leadId) {
    let q = supabase.from('sp_challenges').select(CHALLENGE_COLUMNS).order('created_at', { ascending: false })
    q = leadId ? q.eq('lead_id', leadId) : q.eq('status', 'open')
    return withLeads(spData(await q) || [])
  },

  async addChallenge(row) {
    return (await withLeads([spData(await supabase.from('sp_challenges').insert(row).select(CHALLENGE_COLUMNS).single())]))[0]
  },

  /** raise: { raised: true }; admin reply: { admin_reply }; resolve: { status: 'resolved' }. */
  async updateChallenge(id, change) {
    return (await withLeads([spData(await supabase.from('sp_challenges').update(change).eq('id', id).select(CHALLENGE_COLUMNS).single())]))[0]
  },

  async removeChallenge(id) {
    spData(await supabase.from('sp_challenges').delete().eq('id', id))
  }
}

// KAN-148: sales dashboard, read only; row-level security gives a salesperson their own rows and the admin all.
export const salesDashboard = {
  listPacks: priceCalculator.listPacks,
  listRates: priceCalculator.listRates,
  listLeads: salesLeads.listLeads,
  listStageChances: salesLeads.listStageChances,
  listSalespeople: salesLeads.listSalespeople,
  listTargets: (...a) => salesTargets.listTargets(...a),
  listOrders: (...a) => salesTargets.listOrders(...a),
  listPlans: (...a) => salesGoals.listPlans(...a),
  listGoals: (...a) => salesGoals.listGoals(...a),
  listPlannedActivities: (...a) => salesActivities.listPlannedActivities(...a),
  listChallenges: (...a) => salesActivities.listChallenges(...a),
  // KAN-233 / KAN-253: price lists dated from `from` up to (not including) `to`, for value quoted
  listPriceLists: (...a) => salesLeads.listPriceListsBetween(...a)
}

// KAN-226: expo leads (Marketing). A member sees their own leads; the marketing admin (admin_marketing) and the
// Administrator see everyone's (row-level security on mk_expo_leads, migration 20261224100000).
const EXPO_LEAD_COLUMNS = 'id, owner_id, event_name, name, mobile, segment, follow_up_on, follow_up_how, notes, brand, selling_entity, created_at, updated_at, status, status_reason, status_changed_at, assigned_by, assigned_at, sales_lead_id, handed_over_to, handed_over_by, handed_over_at, expo_id'
const EXPO_COLUMNS = 'id, name, place, starts_on, ends_on, active'
export const expoLeads = {
  /** canRecord: record expo leads (Marketing role, marketing admin, admin); canAdmin: see all leads (admin_marketing, admin). */
  async getAccess() {
    const check = async (permission) => {
      const { data, error } = await supabase.rpc('mk_can', { p_permission: permission })
      if (error) {
        console.error(`Error checking ${permission}:`, error)
        return false
      }
      return Boolean(data)
    }
    const [canRecord, canAdmin] = await Promise.all([check('record_expo_leads'), check('admin_marketing')])
    return { canRecord: canRecord || canAdmin, canAdmin }
  },

  /** KAN-235: the expos kept by the marketing admin (members pick from the open ones). */
  async listExpos() {
    return spData(await supabase.from('mk_expos').select(EXPO_COLUMNS).order('created_at', { ascending: false })) || []
  },

  /** KAN-235 marketing admin: add an expo (id null) or change one (name, place, dates, active). */
  async saveExpo(id, row) {
    if (id) return spData(await supabase.from('mk_expos').update(row).eq('id', id).select(EXPO_COLUMNS).single())
    return spData(await supabase.from('mk_expos').insert(row).select(EXPO_COLUMNS).single())
  },

  async listLeads() {
    return spData(await supabase.from('mk_expo_leads').select(EXPO_LEAD_COLUMNS).order('created_at', { ascending: false })) || []
  },

  async addLead(lead) {
    return spData(await supabase.from('mk_expo_leads').insert(lead).select(EXPO_LEAD_COLUMNS).single())
  },

  async updateLead(id, lead) {
    return spData(await supabase.from('mk_expo_leads').update(lead).eq('id', id).select(EXPO_LEAD_COLUMNS).single())
  },

  async deleteLead(id) {
    spData(await supabase.from('mk_expo_leads').delete().eq('id', id))
  },

  /** Marketing members and lead owners: { user_id, name, is_member } (KAN-227). */
  async listTeam() {
    const { data, error } = await supabase.rpc('mk_team_names')
    if (error) return []
    return data || []
  },

  /** A lead's follow-ups, newest first (KAN-227). */
  async listFollowUps(leadId) {
    return spData(await supabase.from('mk_expo_lead_follow_ups').select('*').eq('lead_id', leadId).order('recorded_at', { ascending: false })) || []
  },

  /** Record a follow-up in one step: history line + lead status and next follow-up (KAN-227). */
  async recordFollowUp(args) {
    const lead = spData(await supabase.rpc('mk_record_follow_up', args))
    return spData(await supabase.from('mk_expo_leads').select(EXPO_LEAD_COLUMNS).eq('id', lead.id).single())
  },

  /** Marketing admin: give leads to another member (KAN-227). */
  /** KAN-257: give leads to another marketing member: own leads (owner), any lead (marketing admin); returns how many moved. */
  async assignLeads(ids, ownerId) {
    const { data, error } = await supabase.rpc('mk_give_expo_leads', { p_ids: ids, p_to: ownerId })
    if (error) throw error
    return Number(data) || 0
  },

  /** Marketing admin: salespeople a lead can be handed to (KAN-228). */
  async listSalespeople() {
    const { data, error } = await supabase.rpc('mk_salespeople')
    if (error) return []
    return data || []
  },

  /** Sales stage of the handed-over leads the caller can see (KAN-228). */
  async listSalesProgress() {
    const { data, error } = await supabase.rpc('mk_sales_progress')
    if (error) return []
    return data || []
  },

  /** Marketing admin: hand an interested lead to a salesperson (KAN-228). */
  async handOver(args) {
    const lead = spData(await supabase.rpc('mk_hand_over_to_sales', args))
    return spData(await supabase.from('mk_expo_leads').select(EXPO_LEAD_COLUMNS).eq('id', lead.id).single())
  },

  /** Marketing admin: keep one lead, move the other's notes and follow-ups to it, remove the other (KAN-227). */
  async mergeLeads(keepId, dropId) {
    spData(await supabase.rpc('mk_merge_expo_leads', { p_keep: keepId, p_drop: dropId }))
    return spData(await supabase.from('mk_expo_leads').select(EXPO_LEAD_COLUMNS).eq('id', keepId).single())
  }
}

// KAN-231: tactical production tracking (PR-MFG-01): work orders with a promised date, packs, stage start and finish.
const MF_WORK_ORDER_COLUMNS = 'id, number, kind, customer_name, customer_phone, promised_on, original_promised_on, note, status, cancel_reason, created_at, done_at'
const MF_PACK_COLUMNS = 'id, number, work_order_id, line_id, stage_id, status, kwh, replaces_pack_id, failed_reason, created_at, done_at'
const MF_LOG_COLUMNS = 'id, pack_id, stage_id, started_at, started_by, ended_at, ended_by, note'
/** Days of history the screens load (open work orders always). */
const MF_HISTORY_DAYS = 120

export const production = {
  /** canRecord: start and finish packs (Production team, production admin, admin); canManageOrders: work orders (Production planner, production admin); canAdmin: settings and time corrections; canView: any of them. */
  async getAccess() {
    const check = async (permission) => {
      const { data, error } = await supabase.rpc('mf_can', { p_permission: permission })
      if (error) {
        console.error(`Error checking ${permission}:`, error)
        return false
      }
      return Boolean(data)
    }
    // KAN-255: manage_work_orders = Production planner (work orders, read-only line); admin_production counts as both.
    const [canRecord, canAdmin, canManageOrders] = await Promise.all([check('record_production'), check('admin_production'), check('manage_work_orders')])
    return { canRecord: canRecord || canAdmin, canAdmin, canManageOrders: canManageOrders || canAdmin, canView: canRecord || canAdmin || canManageOrders }
  },

  /** Stages, open and recent work orders with their lines, packs and stage times, the shop calendar and names. */
  async loadLine() {
    const since = new Date(Date.now() - MF_HISTORY_DAYS * 86400000).toISOString()
    const [stages, orders, logs, names, models] = await Promise.all([
      supabase.from('mf_stages').select('id, code, name, seq, on_line, budget_minutes, parallel').order('seq'),
      supabase.from('mf_work_orders').select(MF_WORK_ORDER_COLUMNS).or(`status.eq.open,created_at.gte.${since}`).order('created_at', { ascending: false }),
      supabase.from('mf_stage_logs').select(MF_LOG_COLUMNS).or(`ended_at.is.null,started_at.gte.${since}`).order('started_at'),
      supabase.rpc('mf_team_names'),
      supabase.from('sp_packs').select('id, chemistry, voltage_v, capacity_ah, active').order('chemistry').order('voltage_v').order('capacity_ah')
    ])
    const workOrders = spData(orders) || []
    const ids = workOrders.map((w) => w.id)
    const [packs, lines] = ids.length
      ? await Promise.all([
          supabase.from('mf_packs').select(MF_PACK_COLUMNS).in('work_order_id', ids).order('created_at'),
          supabase.from('mf_work_order_lines').select('id, work_order_id, pack_model_id, chemistry, voltage_v, capacity_ah, quantity').in('work_order_id', ids)
        ])
      : [{ data: [], error: null }, { data: [], error: null }]
    const calendars = await vehicleService.listShopCalendars().catch(() => [])
    return {
      stages: spData(stages) || [],
      workOrders,
      lines: spData(lines) || [],
      packs: (spData(packs) || []).map((p) => ({ ...p, kwh: Number(p.kwh) })),
      logs: spData(logs) || [],
      names: Object.fromEntries((spData(names) || []).map((n) => [n.user_id, n.name])),
      models: (spData(models) || []).map((m) => ({ ...m, voltage_v: Number(m.voltage_v), capacity_ah: Number(m.capacity_ah) })),
      calendars
    }
  },

  async startStage(packId) {
    spData(await supabase.rpc('mf_start_stage', { p_pack: packId }))
  },

  async finishStage(packId, note) {
    spData(await supabase.rpc('mf_finish_stage', { p_pack: packId, p_note: note || null }))
  },

  /** A pack below the pass mark in the ageing test: to dismantling, with a replacement pack on the work order. */
  async failAgeing(packId, reason) {
    spData(await supabase.rpc('mf_fail_ageing', { p_pack: packId, p_reason: reason }))
  },

  /** Work order requests, materials and recipes, for the material check before release. */
  loadPlanning: () => materials.load(),

  /** Planner or admin: new work order, checked against the materials (a reason is needed when short); returns its id. */
  async createWorkOrder(args, shortReason) {
    return newWorkOrder(args, true, shortReason)
  },

  /** Planner or admin: kept as a request until the material is there. */
  async keepWorkOrderWaiting(args) {
    await newWorkOrder(args, false, '')
  },

  /** Planner or admin: a request becomes a work order; returns the work order id. */
  async releaseRequest(id, promisedOn, shortReason) {
    return spData(await supabase.rpc('mf_release_request', { p_request: id, p_promised: promisedOn, p_reason: shortReason || null }))
  },

  async cancelRequest(id, reason) {
    spData(await supabase.rpc('mf_cancel_request', { p_request: id, p_reason: reason }))
  },

  async updateWorkOrder(id, { customer_name, customer_phone, promised_on, note }) {
    spData(await supabase.rpc('mf_update_work_order', { p_work_order: id, p_customer: customer_name || null, p_phone: customer_phone || null, p_promised: promised_on, p_note: note || null }))
  },

  async cancelWorkOrder(id, reason) {
    spData(await supabase.rpc('mf_cancel_work_order', { p_work_order: id, p_reason: reason }))
  },

  /** Production admin: correct the start and finish of a stage time. */
  async correctLog(logId, startedAt, endedAt) {
    spData(await supabase.rpc('mf_correct_log', { p_log: logId, p_started: startedAt, p_ended: endedAt }))
  },

  /** Production admin: stage time budget (working minutes) and people or machines in parallel. */
  async saveStage(stageId, budgetMinutes, parallel) {
    spData(await supabase.from('mf_stages').update({ budget_minutes: budgetMinutes, parallel }).eq('id', stageId).select('id').single())
  }
}

// Supermarket (phase 1): battery stock before packing and finished; blocks for 1 hour (migration 20261230090000_supermarket).
const SM_UNIT_COLUMNS = 'id, number, serial, pack_model_id, stage, reserved, block_id, mf_pack_id, mf_packs(status)'
/** Supabase returns at most 1000 rows at once. */
const SM_PAGE = 1000
/** Every row of a query; page(from, to) runs it for one range, in a fixed order. */
const allRows = async (page) => {
  const rows = []
  for (let from = 0; ; from += SM_PAGE) {
    const part = spData(await page(from, from + SM_PAGE - 1)) || []
    rows.push(...part)
    if (part.length < SM_PAGE) return rows
  }
}
const newWorkOrder = async ({ kind, customer_name, customer_phone, promised_on, note, lines }, release, shortReason) =>
  spData(await supabase.rpc('mf_new_work_order', { p_kind: kind, p_customer: customer_name || null, p_phone: customer_phone || null, p_promised: promised_on, p_note: note || null, p_lines: lines, p_release: release, p_reason: shortReason || null }))

/** The customer list (contacts), as billing shows it; archived ones left out. */
const loadCustomers = async () => {
  const rows = await allRows((from, to) =>
    supabase.from('contacts').select('id, company_name, contact_name, phone, mobile, gstin, address_line1, address_line2, city, state, postal_code, status').eq('contact_type', 'customer').order('id').range(from, to)
  )
  return rows
    .filter((c) => c.status !== 'archived')
    .map((c) => ({
      id: c.id, name: c.company_name?.trim() || c.contact_name, person: c.contact_name, phone: c.phone || c.mobile || null, gstin: c.gstin || null,
      address: [c.address_line1, c.address_line2].filter(Boolean).join(', ') || null, city: c.city || null, state: c.state || null, pin: c.postal_code || null
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
const saveCustomer = async (id, customer) => spData(await supabase.rpc('bi_save_customer', { p_id: id, p_customer: customer }))

// Billing (supermarket phase 3): every dispatch is one entry to bill; the invoice is made in Busy (migration 20270101090000_billing).
export const billing = {
  /** canBill: accounts fills in the invoice; canPrice: sales admin. */
  async getAccess() {
    const check = async (what) => {
      const { data, error } = await supabase.rpc('bi_can', { p_what: what })
      if (error) {
        console.error(`Error checking billing ${what}:`, error)
        return false
      }
      return Boolean(data)
    }
    const [canBill, canPrice] = await Promise.all([check('bill'), check('price')])
    return { canBill, canPrice }
  },

  /** Still to bill, and billed in the last 120 days. */
  async list() {
    const rows = await allRows((from, to) => supabase.rpc('bi_dispatch_list').order('number').range(from, to))
    return rows.map((d) => ({
      ...d,
      lines: (d.lines || []).map((l) => ({ ...l, voltage_v: Number(l.voltage_v), capacity_ah: Number(l.capacity_ah), unit_price: l.unit_price === null ? null : Number(l.unit_price), gst_pct: Number(l.gst_pct) }))
    }))
  },

  customers: () => loadCustomers(),
  saveCustomer: (id, customer) => saveCustomer(id, customer),

  async markBilled(dispatchId, invoiceNo, date) {
    spData(await supabase.rpc('bi_mark_billed', { p_dispatch: dispatchId, p_invoice: invoiceNo, p_date: date }))
  },

  async setDispatchTerms(dispatchId, customerId, prices, warranty) {
    spData(await supabase.rpc('bi_set_dispatch_terms', { p_dispatch: dispatchId, p_contact: customerId, p_prices: prices, p_warranty: warranty }))
  }
}

// Dealers (supermarket phase 4): own batteries, sales with the signed warranty card, follow-ups (migration 20270102110000_dealers).
export const dealers = {
  /** isDealer: the Dealer role; canManage: sales admin. */
  async getAccess() {
    const check = async (what) => {
      const { data, error } = await supabase.rpc('dl_can', { p_what: what })
      if (error) {
        console.error(`Error checking dealers ${what}:`, error)
        return false
      }
      return Boolean(data)
    }
    const [isDealer, canManage] = await Promise.all([check('dealer'), check('manage')])
    return { isDealer, canManage }
  },

  /** A dealer: the own batteries; the sales admin: those of every dealer. */
  load: async () => spData(await supabase.rpc('dl_batteries')),
  logins: async () => spData(await supabase.rpc('dl_login_list')) || [],
  customers: () => loadCustomers(),

  saveCustomer: (id, customer) => saveCustomer(id, customer),

  // Private bucket, one file per photo (battery id / file).
  async uploadCard(batteryId, photo) {
    const path = `${batteryId}/${crypto.randomUUID()}.jpg`
    const { error } = await supabase.storage.from('dealer-warranty-cards').upload(path, photo, { contentType: 'image/jpeg', upsert: false })
    if (error) throw new Error(`The photo was not saved: ${error.message}. Try again.`)
    return path
  },

  async getCard(path) {
    const { data, error } = await supabase.storage.from('dealer-warranty-cards').download(path)
    if (error) throw new Error(`Could not open the photo: ${error.message}`)
    return data
  },

  /** Sales admin: batteries sold to the dealer before the app, by serial number. */
  async loadBatteries(dealerId, modelId, serials, warranty) {
    spData(await supabase.rpc('dl_load', { p_contact: dealerId, p_model: modelId, p_serials: serials, p_replacement: warranty.replacement, p_service: warranty.service }))
  },

  async removeLoaded(batteryId) {
    spData(await supabase.rpc('dl_unload', { p_unit: batteryId }))
  },

  async addCard(saleId, cardPath) {
    spData(await supabase.rpc('dl_add_card', { p_sale: saleId, p_card: cardPath }))
  },

  async registerSale(batteryId, buyer, soldOn, cardPath) {
    spData(await supabase.rpc('dl_register_sale', { p_unit: batteryId, p_sale: { ...buyer, sold_on: soldOn, card_path: cardPath } }))
  },

  async changeCustomer(saleId, buyer) {
    spData(await supabase.rpc('dl_change_customer', { p_sale: saleId, p_customer: buyer }))
  },

  async followUp(saleId, how, result, note) {
    spData(await supabase.rpc('dl_follow_up', { p_sale: saleId, p_how: how, p_result: result, p_note: note || null }))
  },

  async cancelSale(saleId, reason) {
    spData(await supabase.rpc('dl_cancel_sale', { p_sale: saleId, p_reason: reason }))
  },

  async linkLogin(userId, contactId) {
    spData(await supabase.rpc('dl_link_login', { p_user: userId, p_contact: contactId }))
  }
}

export const supermarket = {
  /** Stock per battery, the blocks and batteries the user may see (a salesperson: the own ones), and names. */
  async load() {
    const since = new Date(Date.now() - 30 * 86400000).toISOString()
    const [models, stock, blocks, units, names, requests, progress, terms] = await Promise.all([
      supabase.from('sp_packs').select('id, chemistry, voltage_v, capacity_ah, active').order('chemistry').order('voltage_v').order('capacity_ah'),
      supabase.rpc('sm_stock'),
      supabase.from('sm_blocks').select('id, number, customer_name, note, status, expires_at, blocked_by, created_at, end_reason, sm_block_lines(block_id, pack_model_id, wanted, blocked)').or(`status.in.(blocked,confirmed),created_at.gte.${since}`).order('created_at', { ascending: false }),
      allRows((from, to) => supabase.from('sm_units').select(SM_UNIT_COLUMNS).eq('status', 'in_stock').order('number').range(from, to)),
      supabase.rpc('sm_people'),
      allRows((from, to) => supabase.from('mf_requests').select('id, block_id, status, cancel_reason, needed_on').not('block_id', 'is', null).order('number').range(from, to)),
      allRows((from, to) => supabase.rpc('mf_request_progress').order('request_id').range(from, to)),
      allRows((from, to) => supabase.rpc('bi_orders').order('block_id').range(from, to))
    ])
    const blockRows = spData(blocks) || []
    return {
      models: (spData(models) || []).map((m) => ({ ...m, voltage_v: Number(m.voltage_v), capacity_ah: Number(m.capacity_ah) })),
      stock: (spData(stock) || []).map((s) => ({ ...s, free: Number(s.free), blocked: Number(s.blocked), reserved: Number(s.reserved) })),
      blocks: blockRows.map(({ sm_block_lines: _lines, ...b }) => b),
      lines: blockRows.flatMap((b) => b.sm_block_lines || []),
      requests: requests.map(({ id, ...r }) => {
        const p = progress.find((x) => x.request_id === id)
        return { ...r, short: !!p?.short, work_order: p?.work_order ?? null, promised_on: p?.promised_on ?? null, made: Number(p?.made ?? 0), total: Number(p?.total ?? 0) }
      }),
      units: units.map(({ mf_packs: pack, ...u }) => ({ ...u, on_line: pack?.status === 'in_line' })),
      terms: terms.map((t) => ({ ...t, prices: Object.fromEntries(Object.entries(t.prices || {}).map(([id, p]) => [id, Number(p)])) })),
      names: Object.fromEntries((spData(names) || []).map((n) => [n.user_id, n.name]))
    }
  },

  customers: () => loadCustomers(),
  saveCustomer: (id, customer) => saveCustomer(id, customer),

  /** Salesperson or sales admin: customer, and price before GST and warranty of each battery. */
  async setTerms(blockId, customerId, prices, warranty) {
    spData(await supabase.rpc('bi_set_order_terms', { p_block: blockId, p_contact: customerId, p_prices: prices, p_warranty: warranty }))
  },

  /** Sales: hold free stock for 1 hour; lines [{ pack_model_id, wanted, block }]. Returns the block id. */
  async block(customer, lines, note) {
    return spData(await supabase.rpc('sm_block', { p_customer: customer, p_lines: lines, p_note: note || null }))
  },

  /** What is short goes to the production planner as a work order request. */
  async confirm(blockId, neededOn) {
    spData(await supabase.rpc('sm_confirm_block', { p_block: blockId, p_needed: neededOn || null }))
  },

  /** Sales: nothing is free, the whole order goes to the planner; lines [{ pack_model_id, quantity }]. Returns the block id. */
  async askWorkOrder(customer, lines, neededOn, note) {
    return spData(await supabase.rpc('sm_ask_work_order', { p_customer: customer, p_lines: lines, p_needed: neededOn || null, p_note: note || null }))
  },

  async release(blockId, reason) {
    spData(await supabase.rpc('sm_release_block', { p_block: blockId, p_reason: reason || null }))
  },

  /** Sales admin: a full hour from now. */
  async extend(blockId) {
    spData(await supabase.rpc('sm_extend_block', { p_block: blockId }))
  },

  /** Production planner or admin: batteries counted by hand. */
  async loadStock(modelId, stage, quantity, serials) {
    return spData(await supabase.rpc('sm_load', { p_model: modelId, p_stage: stage, p_quantity: quantity, p_serials: serials.length ? serials : null }))
  },

  async markPacked(unitIds) {
    spData(await supabase.rpc('sm_mark_packed', { p_units: unitIds }))
  },

  async dispatch(unitIds) {
    spData(await supabase.rpc('sm_dispatch', { p_units: unitIds }))
  },

  async remove(unitId, reason) {
    spData(await supabase.rpc('sm_remove_unit', { p_unit: unitId, p_reason: reason }))
  },

  async free(unitId, reason) {
    spData(await supabase.rpc('sm_free_unit', { p_unit: unitId, p_reason: reason }))
  }
}

// Materials (supermarket phase 2): material list, stock, battery recipe, work order requests (migration 20261230150000_materials_and_requests).
export const materials = {
  /** The planner's view: materials with stock, recipes, and the requests of the last 120 days and all open ones. */
  async load() {
    const since = new Date(Date.now() - MF_HISTORY_DAYS * 86400000).toISOString()
    const [models, list, stock, recipe, requests, progress] = await Promise.all([
      supabase.from('sp_packs').select('id, chemistry, voltage_v, capacity_ah, active').order('chemistry').order('voltage_v').order('capacity_ah'),
      allRows((from, to) => supabase.from('mt_materials').select('id, name, kind, unit, low_level, is_active').order('id').range(from, to)),
      allRows((from, to) => supabase.rpc('mt_stock').order('material_id').range(from, to)),
      allRows((from, to) => supabase.from('mt_bill_of_material_lines').select('pack_model_id, material_id, quantity').order('pack_model_id').order('material_id').range(from, to)),
      allRows((from, to) =>
        supabase
          .from('mf_requests')
          .select('id, number, kind, customer_name, customer_phone, needed_on, note, status, block_id, work_order_id, short_reason, cancel_reason, created_at, mf_request_lines(request_id, pack_model_id, quantity)')
          .or(`status.eq.open,created_at.gte.${since}`)
          .order('number')
          .range(from, to)
      ),
      allRows((from, to) => supabase.rpc('mf_request_progress').order('request_id').range(from, to))
    ])
    return {
      models: (spData(models) || []).map((m) => ({ ...m, voltage_v: Number(m.voltage_v), capacity_ah: Number(m.capacity_ah) })),
      materials: list.map((m) => ({ ...m, low_level: m.low_level === null ? null : Number(m.low_level) })),
      stock: stock.map((s) => ({ ...s, on_hand: Number(s.on_hand), reserved: Number(s.reserved) })),
      recipe: recipe.map((r) => ({ ...r, quantity: Number(r.quantity) })),
      requests: requests.map(({ mf_request_lines: _lines, ...r }) => r),
      requestLines: requests.flatMap((r) => r.mf_request_lines || []),
      progress: progress.map((p) => ({ ...p, made: Number(p.made), total: Number(p.total) }))
    }
  },

  /** The last 50 changes of one material. */
  async history(materialId) {
    return (spData(await supabase.rpc('mt_history', { p_material: materialId })) || []).map((m) => ({ ...m, quantity: Number(m.quantity) }))
  },

  /** id null = a new material, with an optional first count. */
  async saveMaterial({ id, name, kind, unit, low, active, firstCount }) {
    spData(await supabase.rpc('mt_save_material', { p_id: id, p_name: name, p_kind: kind, p_unit: unit, p_low: low, p_active: active, p_first_count: firstCount }))
  },

  async count(materialId, counted, note) {
    spData(await supabase.rpc('mt_count', { p_material: materialId, p_counted: counted, p_note: note || null }))
  },

  /** kind: received (goods) or returned (reusable parts added back). */
  async add(materialId, quantity, kind, note) {
    spData(await supabase.rpc('mt_add', { p_material: materialId, p_quantity: quantity, p_kind: kind, p_note: note || null }))
  },

  /** The whole recipe of a battery; lines [{ material_id, quantity }] for one battery. */
  async saveRecipe(modelId, lines) {
    spData(await supabase.rpc('mt_save_recipe', { p_model: modelId, p_lines: lines }))
  }
}
