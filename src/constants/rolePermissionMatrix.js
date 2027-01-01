const makeEntry = (permission, resource, label, description, options = {}) => ({
  permission,
  resource: resource ?? null,
  label,
  description,
  includeInFull: options.includeInFull !== false
});

export const ROLE_METADATA = {
  admin: {
    label: 'Administrator',
    description: 'Full control over the platform, including system configuration, user management, workflow overrides, and access to all data.'
  },
  creator: {
    label: 'Creator',
    description: 'Prepares job calculations, manages own drafts, submits work for verification, and can maintain supporting inventory records.'
  },
  verifier: {
    label: 'Verifier',
    description: 'Reviews submitted jobs, requests clarifications, and finalises approvals. Limited to oversight capabilities.'
  },
  accountant: {
    label: 'Accountant',
    description: 'Manages day-to-day accounting functions such as contacts, sales, purchases, banking, and statutory compliance.'
  },
  service_advisor: {
    label: 'Service Advisor',
    description: 'Creates service job cards (vehicle, electronics, battery) and records problems, stages, time taken and technicians.'
  },
  service_admin: {
    label: 'Service admin',
    description: 'Runs the service module: job cards, Service set-up and the service admin actions (reopen, move back a phase, close without delivery with a reason). Not users or roles (KAN-167).'
  },
  service_technician: {
    label: 'Service Technician',
    description: 'Sees only My work and their own job cards: starts and finishes assigned stages, does inspections, records spares and own time (KAN-106, KAN-121).'
  },
  sales: {
    label: 'Sales',
    description: 'Uses the price calculator (LFP and NMC pack prices from the price per Wh, with GST) and keeps own leads with price lists. Cannot change prices or see other salespeople\'s leads.'
  },
  marketing: {
    label: 'Marketing',
    description: 'Records expo leads (name, mobile, customer segment, follow-up, notes) with voice typing and sees own leads. Cannot see other members\' leads (KAN-226).'
  },
  production: {
    label: 'Production team',
    description: 'Starts and finishes packs at each stage of the pack line and sees the line, work orders and bottleneck (KAN-231).'
  },
  production_planner: {
    label: 'Production planner',
    description: 'Creates, changes and cancels production work orders (customer, promised date, batteries) and sees the line, output, bottleneck and times. Does not start or finish packs (KAN-255).'
  },
  dealer: {
    label: 'Dealer',
    description: 'For dealers outside the company: sees only the batteries sent to them, registers sales with the signed warranty card and follows up with their customers. Link the login to the dealer in Sales → Dealers. Do not combine with other roles.'
  },
  operator: {
    label: 'Operator',
    description: 'Processes cell grading reports with the grouping rules published by an administrator.'
  },
  user: {
    label: 'Standard User',
    description: 'Can work on their own records with restricted visibility into broader system data.'
  }
};

export const PERMISSION_COLUMNS = [
  { key: 'full', label: 'Full' },
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'approve', label: 'Approve' },
  { key: 'others', label: 'Others' }
];

export const PERMISSION_MATRIX = [
  {
    module: 'Administration',
    description: 'System-level capabilities and governance controls.',
    rows: [
      {
        key: 'admin_management',
        label: 'User & Role Management',
        actions: {
          view: [
            makeEntry('view_analytics', 'analytics', 'View system analytics', 'Allows viewing platform overview analytics and dashboards.')
          ],
          others: [
            makeEntry('manage_users', 'users', 'Manage users', 'Create, update, or deactivate user accounts.'),
            makeEntry('manage_roles', 'roles', 'Manage roles', 'Assign and configure application roles and permissions.')
          ]
        }
      }
    ]
  },
  {
    module: 'Optimization Jobs',
    description: 'Authoring, reviewing, and governing AH balancer job cards.',
    rows: [
      {
        key: 'jobs_optimizer',
        label: 'Pack manufacturing',
        actions: {
          view: [makeEntry('use_job_optimizer', 'jobs', 'Use Job Optimizer', 'See Pack manufacturing (Job Optimizer) in the menu. Without it the page is hidden (KAN-168).')]
        }
      },
      {
        key: 'jobs_all',
        label: 'Jobs (All Records)',
        actions: {
          view: [makeEntry('view_all_jobs', 'jobs', 'View all jobs', 'Provides visibility into every job regardless of owner.')],
          edit: [makeEntry('edit_all_jobs', 'jobs', 'Edit all jobs', 'Allows editing any job record in the system.')],
          delete: [makeEntry('delete_all_jobs', 'jobs', 'Delete all jobs', 'Allows deleting any job from the system.')],
          approve: [
            makeEntry('verify_jobs', 'jobs', 'Verify jobs', 'Approve or reject job calculations.'),
            makeEntry('request_modification', 'jobs', 'Request modifications', 'Send jobs back to creators with revision notes.')
          ],
          others: [
            makeEntry('bypass_workflow', 'jobs', 'Bypass workflow', 'Override workflow restrictions for urgent corrections.')
          ]
        }
      },
      {
        key: 'jobs_own',
        label: 'Jobs (Own Records)',
        actions: {
          view: [makeEntry('view_own_jobs', 'jobs', 'View own jobs', 'View jobs created by the current user.')],
          create: [makeEntry('create_jobs', 'jobs', 'Create jobs', 'Create new job calculations.')],
          edit: [makeEntry('edit_own_jobs', 'jobs', 'Edit own jobs', 'Edit drafts or jobs requiring modification that were created by the user.')],
          delete: [
            makeEntry('delete_own_jobs', 'jobs', 'Delete own jobs', 'Delete own job records.'),
            makeEntry('delete_own_draft_jobs', 'jobs', 'Delete drafts', 'Delete draft jobs prior to submission.')
          ],
          approve: [makeEntry('submit_for_review', 'jobs', 'Submit for review', 'Submit completed jobs for verifier review.')],
          others: [makeEntry('view_verification_history', 'jobs', 'View verification history', 'Access verification logs and reviewer comments.')]
        }
      },
      {
        key: 'jobs_data',
        label: 'Data Export & Analytics',
        actions: {
          view: [makeEntry('view_analytics', 'analytics', 'View analytics', 'Review analytics specific to job performance.')],
          others: [
            makeEntry('export_all_data', 'data', 'Export all data', 'Export system-wide datasets for analysis.'),
            makeEntry('export_own_data', 'data', 'Export own data', 'Export data authored by the current user.')
          ]
        }
      }
    ]
  },
  {
    module: 'Cell Grouping',
    description: 'Grading report processing with the LFP / NMC / LFP 6Ah grouping rules.',
    rows: [
      {
        key: 'cell_grouping_rules',
        label: 'Grouping Rules (YAML)',
        actions: {
          others: [
            makeEntry('manage_grouping_rules', 'cell_grouping', 'Manage grouping rules', 'Upload and publish the LFP / NMC / LFP 6Ah grouping rules used for grading reports.')
          ]
        }
      },
      {
        key: 'cell_grouping_reports',
        label: 'Grading Reports',
        actions: {
          others: [
            makeEntry('process_grading_reports', 'cell_grouping', 'Process grading reports', 'Upload grading-machine reports and group cells with the published rules.')
          ]
        }
      },
      {
        key: 'cell_grouping_admin',
        label: 'Cell grading admin',
        actions: {
          others: [
            makeEntry('admin_cell_grading', 'cell_grouping', 'Cell grading admin', 'Grading history, Unassigned cells (NA), approve devices and set the office network. Also opens Group cells (KAN-217). Not users or roles (KAN-167).')
          ]
        }
      }
    ]
  },
  {
    module: 'Service',
    description: 'Workshop job cards for vehicle, electronics and battery service: stages, time taken, technicians, spares and labour.',
    rows: [
      {
        key: 'vehicle_service_job_cards',
        label: 'Job Cards',
        actions: {
          view: [makeEntry('view_job_cards', 'vehicle_service', 'View job cards', 'See job cards, their stages, time taken and charges.')],
          create: [makeEntry('manage_job_cards', 'vehicle_service', 'Manage job cards', 'Create job cards and record problems, stages and technicians while open.')]
        }
      },
      {
        key: 'vehicle_service_charges',
        label: 'Spares & Labour',
        actions: {
          others: [makeEntry('record_job_charges', 'vehicle_service', 'Record job charges', 'Record spares and labour on completed job cards, and close them.')]
        }
      },
      {
        key: 'vehicle_service_setup',
        label: 'Service Set-up',
        actions: {
          others: [makeEntry('manage_service_setup', 'vehicle_service', 'Manage service set-up', 'Maintain the service stages and the technician list.')]
        }
      },
      {
        key: 'vehicle_service_admin',
        label: 'Service admin',
        actions: {
          others: [makeEntry('admin_service', 'vehicle_service', 'Service admin', 'Reopen a job card, move it back a phase, close it without a delivery (with a reason). Also opens the job cards (KAN-217). Not users or roles (KAN-167).')]
        }
      }
    ]
  },
  {
    module: 'Sales price calculator',
    description: 'Price per Wh for LFP and NMC, their pack lists, and the price calculator (KAN-139, KAN-140).',
    rows: [
      {
        key: 'sales_price_calculator',
        label: 'Price calculator',
        actions: {
          view: [makeEntry('use_price_calculator', 'sales', 'Use the price calculator', 'Read the packs and price per Wh and work out the price with GST.')],
          others: [makeEntry('manage_prices', 'sales', 'Manage prices', 'Change the LFP and NMC price per Wh and their pack lists.')]
        }
      },
      {
        key: 'sales_admin',
        label: 'Sales admin',
        actions: {
          others: [makeEntry('admin_sales', 'sales', 'Sales admin', 'All leads and assigning them, team views, targets, approving plans, replying to challenges, validating orders. Also opens the sales screens (KAN-217). Not prices, users or roles (KAN-167).')]
        }
      }
    ]
  },
  {
    module: 'Marketing',
    description: 'Expo leads: record visitors at expos and events, with voice typing (KAN-226).',
    rows: [
      {
        key: 'marketing_expo_leads',
        label: 'Expo leads',
        actions: {
          create: [makeEntry('record_expo_leads', 'marketing', 'Record expo leads', 'Record expo visitors and see, change and remove own expo leads.')]
        }
      },
      {
        key: 'marketing_admin',
        label: 'Marketing admin',
        actions: {
          others: [makeEntry('admin_marketing', 'marketing', 'Marketing admin', 'See, change and download every member\'s expo leads. Also opens Expo leads. Not users or roles.')]
        }
      }
    ]
  },
  {
    module: 'Production',
    description: 'Pack line tracking: start and finish packs at each stage, work orders with a promised date, bottleneck (KAN-231).',
    rows: [
      {
        key: 'production_line',
        label: 'Pack line',
        actions: {
          create: [makeEntry('record_production', 'production', 'Record production', 'Start and finish packs at the line stages; see work orders and the bottleneck.')]
        }
      },
      {
        key: 'production_work_orders',
        label: 'Work orders',
        actions: {
          create: [makeEntry('manage_work_orders', 'production', 'Manage work orders', 'Create, change and cancel work orders with the promised date; see the production pages. Does not start or finish packs (KAN-255).')]
        }
      },
      {
        key: 'production_admin',
        label: 'Production admin',
        actions: {
          others: [makeEntry('admin_production', 'production', 'Production admin', 'Work orders and promised dates, stage time budgets, time corrections. Also opens the pack line and manages work orders. Not users or roles.')]
        }
      }
    ]
  },
  {
    module: 'Inventory',
    description: 'Stock, transactions, and traceability controls.',
    rows: [
      {
        key: 'inventory_items',
        label: 'Inventory Items',
        actions: {
          view: [makeEntry('view_inventory', 'inventory', 'View inventory', 'Browse catalogue items and quantities.')],
          create: [makeEntry('add_inventory_items', 'inventory', 'Add inventory items', 'Add new tracked inventory items.')],
          edit: [makeEntry('edit_inventory_items', 'inventory', 'Edit inventory items', 'Update item attributes, cost, or metadata.')],
          delete: [makeEntry('delete_inventory_items', 'inventory', 'Delete inventory items', 'Remove inventory records that are obsolete or duplicated.')]
        }
      },
      {
        key: 'inventory_transactions',
        label: 'Inventory Transactions',
        actions: {
          create: [makeEntry('manage_inventory_transactions', 'inventory', 'Record inventory transactions', 'Create stock movements such as receipts, issues, or adjustments.')]
        }
      },
      {
        key: 'inventory_reports',
        label: 'Inventory Reports',
        actions: {
          view: [makeEntry('view_inventory_reports', 'inventory', 'View inventory reports', 'Access valuation, COGS, and trend reports.')]
        }
      }
    ]
  },
  {
    module: 'Contacts',
    description: 'Centralised customer and vendor master data with ownership tracking.',
    rows: [
      {
        key: 'contacts_customers',
        label: 'Customers',
        actions: {
          view: [makeEntry('view_customers', 'contacts', 'View customers', 'Browse customer directory and account summary overview.')],
          create: [makeEntry('create_customers', 'contacts', 'Create customers', 'Add new customer organisations or individuals.')],
          edit: [makeEntry('edit_customers', 'contacts', 'Edit customers', 'Modify customer profile, billing, and payment settings.')],
          delete: [makeEntry('delete_customers', 'contacts', 'Delete customers', 'Archive or remove customer records when permitted.')],
          others: [
            makeEntry('assign_customer_owner', 'contacts', 'Assign owner', 'Assign responsibility or territory ownership for a customer.'),
            makeEntry('manage_customer_transactions', 'contacts', 'Handle customer transactions', 'Allow applying credits, notes, or statement updates for assigned customers.')
          ]
        }
      },
      {
        key: 'contacts_vendors',
        label: 'Vendors',
        actions: {
          view: [makeEntry('view_vendors', 'contacts', 'View vendors', 'Browse vendor master data.')],
          create: [makeEntry('create_vendors', 'contacts', 'Create vendors', 'Register new vendors and supplier partners.')],
          edit: [makeEntry('edit_vendors', 'contacts', 'Edit vendors', 'Update vendor contact, compliance, or payment instructions.')],
          delete: [makeEntry('delete_vendors', 'contacts', 'Delete vendors', 'Deactivate or remove vendor records.')],
          others: [
            makeEntry('manage_vendor_bank_details', 'contacts', 'Manage bank details', 'Maintain vendor bank accounts for payouts and refunds.')
          ]
        }
      }
    ]
  },
  {
    module: 'Sales & Estimates',
    description: 'Quote-to-cash processes including estimates, invoices, and revenue tracking.',
    rows: [
      {
        key: 'sales_estimates',
        label: 'Estimates',
        actions: {
          view: [makeEntry('view_estimates', 'estimates', 'View estimates', 'Access customer estimates and proposal status.')],
          create: [makeEntry('create_estimates', 'estimates', 'Create estimates', 'Draft new estimates for customers or prospects.')],
          edit: [makeEntry('edit_estimates', 'estimates', 'Edit estimates', 'Update line items, taxes, or validity on estimates.')],
          delete: [makeEntry('delete_estimates', 'estimates', 'Delete estimates', 'Remove estimates no longer required.')],
          approve: [makeEntry('approve_estimates', 'estimates', 'Approve estimates', 'Approve or sign off estimates prior to sharing.')],
          others: [
            makeEntry('send_estimates', 'estimates', 'Send estimates', 'Email or share estimates with customers directly.'),
            makeEntry('convert_estimates', 'estimates', 'Convert to invoice', 'Convert winning estimates into invoices automatically.')
          ]
        }
      },
      {
        key: 'sales_invoices',
        label: 'Invoices',
        actions: {
          view: [makeEntry('view_invoices', 'invoices', 'View invoices', 'View invoices, balances, and payment history.')],
          create: [makeEntry('create_invoices', 'invoices', 'Create invoices', 'Generate invoices for goods or services rendered.')],
          edit: [makeEntry('edit_invoices', 'invoices', 'Edit invoices', 'Update invoice details before or after issuance.')],
          delete: [makeEntry('delete_invoices', 'invoices', 'Delete invoices', 'Void or delete invoices when necessary.')],
          approve: [makeEntry('approve_invoices', 'invoices', 'Approve invoices', 'Authorise invoices for release to customers.')],
          others: [
            makeEntry('bill_dispatches', 'invoices', 'Bill dispatches', 'Opens Sales → Billing: dispatched batteries still to bill, fill in the Busy invoice number.'),
            makeEntry('send_invoices', 'invoices', 'Send invoices', 'Distribute invoices via email or sharing links.'),
            makeEntry('record_invoice_payments', 'invoices', 'Record payments', 'Capture customer payments and allocate against invoices.'),
            makeEntry('write_off_invoices', 'invoices', 'Write-off invoices', 'Write off irrecoverable balances or bad debt.')
          ]
        }
      },
      {
        key: 'sales_transactions',
        label: 'Sales Transactions',
        actions: {
          view: [makeEntry('view_sales_transactions', 'sales_transactions', 'View sales transactions', 'Review recorded sales and COGS impact.')],
          create: [makeEntry('create_sales_transactions', 'sales_transactions', 'Record sales transactions', 'Record ad-hoc sales or point-of-sale entries.')],
          edit: [makeEntry('edit_sales_transactions', 'sales_transactions', 'Edit sales transactions', 'Amend sales transaction details for accuracy.')],
          delete: [makeEntry('delete_sales_transactions', 'sales_transactions', 'Delete sales transactions', 'Reverse or remove sales entries when required.')]
        }
      }
    ]
  },
  {
    module: 'Purchases & Bills',
    description: 'Procure-to-pay controls for purchase orders, bills, and vendor credits.',
    rows: [
      {
        key: 'purchases_po',
        label: 'Purchase Orders',
        actions: {
          view: [makeEntry('view_purchase_orders', 'purchase_orders', 'View purchase orders', 'Access purchase orders and approval status.')],
          create: [makeEntry('create_purchase_orders', 'purchase_orders', 'Create purchase orders', 'Raise purchase orders for vendor procurement.')],
          edit: [makeEntry('edit_purchase_orders', 'purchase_orders', 'Edit purchase orders', 'Modify quantities, pricing, or delivery schedules.')],
          delete: [makeEntry('delete_purchase_orders', 'purchase_orders', 'Delete purchase orders', 'Cancel or delete unnecessary purchase orders.')],
          approve: [makeEntry('approve_purchase_orders', 'purchase_orders', 'Approve purchase orders', 'Authorise purchase orders for release to vendors.')],
          others: [
            makeEntry('convert_purchase_orders', 'purchase_orders', 'Convert to bills', 'Convert fulfilled purchase orders into bills.')
          ]
        }
      },
      {
        key: 'purchases_bills',
        label: 'Bills & Vendor Invoices',
        actions: {
          view: [makeEntry('view_bills', 'bills', 'View bills', 'Review vendor bills, due dates, and payment status.')],
          create: [makeEntry('create_bills', 'bills', 'Create bills', 'Capture vendor invoices or expenses.')],
          edit: [makeEntry('edit_bills', 'bills', 'Edit bills', 'Update bill line items, taxes, or allocations.')],
          delete: [makeEntry('delete_bills', 'bills', 'Delete bills', 'Void or delete vendor bills when needed.')],
          approve: [makeEntry('approve_bills', 'bills', 'Approve bills', 'Authorise bills for payment processing.')],
          others: [
            makeEntry('record_bill_payments', 'bills', 'Record bill payments', 'Capture vendor payments, advances, or settlements.'),
            makeEntry('apply_bill_credits', 'bills', 'Apply credits', 'Apply debit/credit notes against outstanding bills.')
          ]
        }
      }
    ]
  },
  {
    module: 'Accounts & Payments',
    description: 'Receivables and payables management, reconciliation, and adjustments.',
    rows: [
      {
        key: 'accounts_receivable',
        label: 'Accounts Receivable',
        actions: {
          view: [makeEntry('view_accounts_receivable', 'accounts', 'View receivables', 'View outstanding customer balances and ageing.')],
          others: [
            makeEntry('record_customer_payments', 'accounts', 'Record customer payments', 'Log customer receipts, including partial and advance payments.'),
            makeEntry('manage_credit_notes', 'accounts', 'Manage credit notes', 'Issue and apply customer credit notes to balances.')
          ]
        }
      },
      {
        key: 'accounts_payable',
        label: 'Accounts Payable',
        actions: {
          view: [makeEntry('view_accounts_payable', 'accounts', 'View payables', 'Monitor outstanding vendor balances and due dates.')],
          others: [
            makeEntry('record_vendor_payments', 'accounts', 'Record vendor payments', 'Record vendor payments, part-payments, and retainers.'),
            makeEntry('manage_debit_notes', 'accounts', 'Manage debit notes', 'Create and apply vendor debit notes against bills.')
          ]
        }
      }
    ]
  },
  {
    module: 'Banking',
    description: 'Bank account administration, reconciliations, and statement imports.',
    rows: [
      {
        key: 'banking_accounts',
        label: 'Bank Accounts',
        actions: {
          view: [makeEntry('view_bank_accounts', 'banking', 'View bank accounts', 'Access bank account ledger balances and meta data.')],
          create: [makeEntry('create_bank_accounts', 'banking', 'Create bank accounts', 'Add new bank accounts or cash books.')],
          edit: [makeEntry('edit_bank_accounts', 'banking', 'Edit bank accounts', 'Update account details, default status, or sync settings.')],
          delete: [makeEntry('delete_bank_accounts', 'banking', 'Delete bank accounts', 'Close or archive unused bank accounts.')],
          others: [
            makeEntry('reconcile_bank_accounts', 'banking', 'Reconcile accounts', 'Perform bank reconciliations and lock reconciled periods.')
          ]
        }
      },
      {
        key: 'banking_transactions',
        label: 'Bank Transactions',
        actions: {
          view: [makeEntry('view_bank_transactions', 'banking', 'View bank transactions', 'Review imported or manually recorded bank transactions.')],
          create: [makeEntry('create_bank_transactions', 'banking', 'Create bank transactions', 'Record manual receipts, payments, and transfers.')],
          edit: [makeEntry('edit_bank_transactions', 'banking', 'Edit bank transactions', 'Amend bank entries prior to reconciliation.')],
          delete: [makeEntry('delete_bank_transactions', 'banking', 'Delete bank transactions', 'Remove duplicate or erroneous bank transactions.')],
          others: [
            makeEntry('import_bank_transactions', 'banking', 'Import bank feeds', 'Upload or sync bank statements and feeds.')
          ]
        }
      }
    ]
  },
  {
    module: 'Tax & Compliance',
    description: 'Manage statutory tax rates, categories, and filing preparation.',
    rows: [
      {
        key: 'tax_rates',
        label: 'Tax Rates',
        actions: {
          view: [makeEntry('view_tax_rates', 'tax', 'View tax rates', 'View configured indirect tax rates and validity.')],
          create: [makeEntry('create_tax_rates', 'tax', 'Create tax rates', 'Add new GST/VAT rates or cess components.')],
          edit: [makeEntry('edit_tax_rates', 'tax', 'Edit tax rates', 'Modify rate slabs and associated accounts.')],
          delete: [makeEntry('delete_tax_rates', 'tax', 'Delete tax rates', 'De-activate or delete obsolete tax rates.')]
        }
      },
      {
        key: 'tax_categories',
        label: 'Tax Categories',
        actions: {
          view: [makeEntry('view_tax_categories', 'tax', 'View tax categories', 'Review classification of items and services for tax.')],
          create: [makeEntry('create_tax_categories', 'tax', 'Create tax categories', 'Define new tax categories for items or services.')],
          edit: [makeEntry('edit_tax_categories', 'tax', 'Edit tax categories', 'Update category rules and associated rates.')],
          delete: [makeEntry('delete_tax_categories', 'tax', 'Delete tax categories', 'Remove categories no longer in use.')],
          others: [
            makeEntry('manage_tax_filings', 'tax', 'Manage tax filings', 'Prepare, export, and mark statutory filings (GST, VAT, etc.) as completed.')
          ]
        }
      }
    ]
  },
  {
    module: 'Financial Reports',
    description: 'Business performance dashboards and statutory financial reporting.',
    rows: [
      {
        key: 'reports_pl',
        label: 'Profit & Loss',
        actions: {
          view: [makeEntry('view_pl_reports', 'reports', 'View P&L', 'Access profit and loss reports with drill-down detail.')]
        }
      },
      {
        key: 'reports_sales',
        label: 'Sales Reports',
        actions: {
          view: [makeEntry('view_sales_reports', 'reports', 'View sales reports', 'Review sales performance, revenue trends, and margins.')]
        }
      },
      {
        key: 'reports_purchases',
        label: 'Purchase Reports',
        actions: {
          view: [makeEntry('view_purchase_reports', 'reports', 'View purchase reports', 'Analyse vendor spend and procurement trends.')]
        }
      },
      {
        key: 'reports_cashflow',
        label: 'Cashflow & Other',
        actions: {
          view: [makeEntry('view_cashflow_reports', 'reports', 'View cashflow reports', 'View cashflow, balance sheet, and other management reports.')]
        }
      }
    ]
  }
];

export const PERMISSION_CONFIG_KEYS = (() => {
  const keys = new Set();
  const makeKey = (permission, resource) => `${permission}::${resource ?? 'null'}`;

  PERMISSION_MATRIX.forEach(module => {
    module.rows.forEach(row => {
      Object.values(row.actions).forEach(value => {
        if (!Array.isArray(value)) return;
        value.forEach(entry => {
          if (!entry?.permission) return;
          keys.add(makeKey(entry.permission, entry.resource));
        });
      });
    });
  });

  return keys;
})();

export const makePermissionKey = (permission, resource) => `${permission}::${resource ?? 'null'}`;
