import type { McpToolDefinition, ParsedDataset } from '../types/hub';
import { parseCsvText } from '../lib/mlEngine';

export const MCP_TOOL_CATALOG: McpToolDefinition[] = [
  // A. System Tools (Phase 1 Core + Extended)
  {
    name: 'system_info',
    category: 'system',
    description: 'Returns operating system platform, architecture, hostname, Node/Python runtime, CPU model, and system uptime.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        include_network: {
          type: 'boolean',
          description: 'Include active non-internal network interface addresses',
          default: false,
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Host platform metadata, CPU specification, uptime, and optional network bindings.',
    },
  },
  {
    name: 'cpu_usage',
    category: 'system',
    description: 'Measures instantaneous and per-core CPU utilization percentages along with 1m/5m/15m load averages.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        per_core: {
          type: 'boolean',
          description: 'Return per-logical-core utilization breakdown',
          default: true,
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Aggregate CPU percentage, logical core count, load average, and per-core snapshot.',
    },
  },
  {
    name: 'memory_usage',
    category: 'system',
    description: 'Reports total, used, free physical RAM and Node process heap allocation in gigabytes and percentage.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        include_heap: {
          type: 'boolean',
          description: 'Include runtime heap and RSS breakdown',
          default: true,
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Total/used/free RAM metrics and runtime memory footprint.',
    },
  },
  {
    name: 'disk_usage',
    category: 'system',
    description: 'Inspects workspace volume capacity, used storage, available space, and utilization ratio.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        mount_point: {
          type: 'string',
          description: 'Workspace mount identifier to inspect',
          default: 'workspace',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Volume capacity and free space metrics in GB.',
    },
  },
  {
    name: 'running_processes',
    category: 'system',
    description: 'Lists top active services and worker processes sorted by CPU or memory usage.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'number',
          description: 'Maximum number of processes to return (1-20)',
          default: 8,
        },
        sort_by: {
          type: 'string',
          description: 'Sort metric',
          enum: ['cpu', 'memory'],
          default: 'cpu',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Array of active process entries with PID, name, CPU%, and RAM MB.',
    },
  },
  {
    name: 'network_info',
    category: 'system',
    description: 'Enumerates local network adapters, IPv4/IPv6 addresses, and loopback status.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        include_internal: {
          type: 'boolean',
          description: 'Include loopback interfaces',
          default: false,
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Network interface inventory.',
    },
  },

  // B. File Management Tools (Strictly Confined Sandbox)
  {
    name: 'directory_listing',
    category: 'files',
    description: 'Lists files and subdirectories inside the confined MCP sandbox workspace directory.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        subpath: {
          type: 'string',
          description: 'Relative path inside sandbox_workspace (defaults to root)',
          default: '',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'List of directory entries with name, type, and byte size.',
    },
  },
  {
    name: 'file_read',
    category: 'files',
    description: 'Reads UTF-8 text content from an approved file inside sandbox_workspace with path-traversal protection.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative file path within sandbox_workspace',
          default: 'welcome.md',
        },
      },
      required: ['path'],
    },
    outputSchema: {
      type: 'object',
      description: 'File text content and byte metadata.',
    },
  },
  {
    name: 'file_write',
    category: 'files',
    description: 'Creates or updates a file strictly inside sandbox_workspace. Blocks directory traversal attempts.',
    permission: 'workspace_write',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative destination path inside sandbox_workspace',
          default: 'notes/session_log.txt',
        },
        content: {
          type: 'string',
          description: 'UTF-8 text content to write',
          default: 'ML-MCP HUB verification write test.',
        },
      },
      required: ['path', 'content'],
    },
    outputSchema: {
      type: 'object',
      description: 'Write confirmation with normalized path and bytes written.',
    },
  },
  {
    name: 'file_search',
    category: 'files',
    description: 'Searches sandbox_workspace filenames and text contents matching a query substring.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Filename or content substring to match',
          default: 'mcp',
        },
      },
      required: ['query'],
    },
    outputSchema: {
      type: 'object',
      description: 'Matching relative file paths and snippet previews.',
    },
  },

  // C. Automation Tools (Allowlisted + Kill Switch Protected)
  {
    name: 'open_application',
    category: 'automation',
    description: 'Validates and dispatches an allowlisted local application launch request (blocked when Automation Kill Switch is enabled).',
    permission: 'automation_restricted',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        app_name: {
          type: 'string',
          description: 'Allowlisted application identifier',
          enum: ['notepad', 'calculator', 'vscode', 'explorer', 'terminal'],
          default: 'vscode',
        },
      },
      required: ['app_name'],
    },
    outputSchema: {
      type: 'object',
      description: 'Allowlist verification and execution dispatch status.',
    },
  },
  {
    name: 'open_website',
    category: 'automation',
    description: 'Validates a target documentation domain against the security allowlist for safe browser launch.',
    permission: 'automation_restricted',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        domain: {
          type: 'string',
          description: 'Approved documentation hostname',
          enum: ['modelcontextprotocol.io', 'docs.python.org', 'scikit-learn.org', 'ai.google.dev', 'github.com'],
          default: 'modelcontextprotocol.io',
        },
      },
      required: ['domain'],
    },
    outputSchema: {
      type: 'object',
      description: 'Validated HTTPS URL and policy check result.',
    },
  },

  // D. Python Tools
  {
    name: 'python_code_validation',
    category: 'python',
    description: 'Statically analyzes a Python snippet for syntax structure and restricted calls (os.system, subprocess, eval, exec).',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'Python source code to inspect',
          default: 'import math\ndef rmse(errors):\n    return math.sqrt(sum(e*e for e in errors) / len(errors))',
        },
      },
      required: ['code'],
    },
    outputSchema: {
      type: 'object',
      description: 'Static safety report, line count, and flagged security violations.',
    },
  },
  {
    name: 'python_environment_info',
    category: 'python',
    description: 'Returns target Windows 11 Python 3.11+ venv specification and pinned MCP/RAG/ML dependency blueprint.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Target Python runtime, venv path, and pinned package versions.',
    },
  },

  // E. Machine Learning Tools (All 14 Phase 7 MCP Tools + Backward-Compatible Aliases)
  {
    name: 'ml_analyze_dataset',
    category: 'ml',
    description: 'Validates dataset schema, missing values, duplicates, and runs statistical profiling.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Registered dataset identifier',
          default: 'student_performance',
        },
        target_column: {
          type: 'string',
          description: 'Optional target column to validate',
          default: '',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Validation report and full statistical profile.',
    },
  },
  {
    name: 'ml_profile_dataset',
    category: 'ml',
    description: 'Generates descriptive column statistics, IQR outlier bounds, correlations, and sample rows.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Registered dataset identifier',
          default: 'housing_prices',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Column types, missing counts, IQR bounds, and correlation pairs.',
    },
  },
  {
    name: 'ml_preprocess_dataset',
    category: 'ml',
    description: 'Applies missing-value imputation, duplicate removal, IQR outlier clipping, and optional z-score scaling.',
    permission: 'workspace_write',
    timeoutMs: 8000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Registered dataset identifier',
          default: 'housing_prices',
        },
        strategy: {
          type: 'string',
          description: 'Missing value handling strategy',
          enum: ['mean', 'median', 'drop'],
          default: 'mean',
        },
        drop_duplicates: {
          type: 'boolean',
          description: 'Remove exact duplicate rows',
          default: true,
        },
        clip_outliers: {
          type: 'boolean',
          description: 'Clip numeric values outside 1.5*IQR bounds',
          default: false,
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Preprocessing counts and updated dataset summary.',
    },
  },
  {
    name: 'ml_detect_task_type',
    category: 'ml',
    description: 'Automatically detects classification, regression, clustering, anomaly, or text classification task and flags ambiguous targets.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Registered dataset identifier',
          default: 'student_performance',
        },
        target_column: {
          type: 'string',
          description: 'Target column name',
          default: '',
        },
        user_confirmed_target: {
          type: 'boolean',
          description: 'Whether the user confirmed an ambiguous target',
          default: false,
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Detected task type, ambiguity status, confidence, and candidate algorithms.',
    },
  },
  {
    name: 'ml_train_model',
    category: 'ml',
    description: 'Trains any supported Classification, Regression, Clustering, Anomaly Detection, or Text Classification model.',
    permission: 'workspace_write',
    timeoutMs: 12000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          default: 'iris_species',
        },
        algorithm: {
          type: 'string',
          description: 'ML algorithm to fit',
          enum: [
            'logistic_regression',
            'decision_tree_classifier',
            'random_forest_classifier',
            'knn_classifier',
            'svm_classifier',
            'linear_regression',
            'decision_tree_regressor',
            'random_forest_regressor',
            'kmeans_clustering',
            'dbscan_clustering',
            'hierarchical_clustering',
            'isolation_forest',
            'tfidf_naive_bayes',
          ],
          default: 'logistic_regression',
        },
        target_column: {
          type: 'string',
          description: 'Optional target column override',
          default: '',
        },
      },
      required: ['dataset_id', 'algorithm'],
    },
    outputSchema: {
      type: 'object',
      description: 'Trained model ID, version, task-specific metrics, CV score, and feature importance.',
    },
  },
  {
    name: 'ml_train_automl',
    category: 'ml',
    description: 'Runs leakage-free AutoML pipeline across candidate estimators with CV ranking and persists the best versioned model.',
    permission: 'workspace_write',
    timeoutMs: 15000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          default: 'student_performance',
        },
        target_column: {
          type: 'string',
          description: 'Target column name (optional, uses dataset default)',
          default: '',
        },
        user_confirmed_target: {
          type: 'boolean',
          description: 'Confirm ambiguous integer targets before running AutoML',
          default: true,
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Winning model summary and multi-estimator leaderboard.',
    },
  },
  {
    name: 'ml_compare_models',
    category: 'ml',
    description: 'Compares all trained models currently registered in the ML Engine side by side.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Leaderboard of trained models with version, task type, dataset, and metrics.',
    },
  },
  {
    name: 'ml_evaluate_model',
    category: 'ml',
    description: 'Evaluates a registered ML model and returns full task-appropriate metrics, confusion matrix, and Markdown report.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        model_id: {
          type: 'string',
          description: 'Trained model ID (optional, defaults to latest registered model)',
          default: '',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Task-specific evaluation metrics, confusion matrix, and report.',
    },
  },
  {
    name: 'ml_evaluate',
    category: 'ml',
    description: 'Evaluates a registered ML model (alias of ml_evaluate_model).',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        model_id: {
          type: 'string',
          description: 'Trained model ID (optional, defaults to latest registered model)',
          default: '',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Task-specific evaluation metrics and feature importance ranking.',
    },
  },
  {
    name: 'ml_predict',
    category: 'ml',
    description: 'Runs live inference using a registered trained ML model on supplied feature or text inputs and records prediction history.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        model_id: {
          type: 'string',
          description: 'Trained model ID (optional, defaults to latest trained model)',
          default: '',
        },
        features_json: {
          type: 'string',
          description: 'JSON object mapping feature names to numeric or string values',
          default: '{"sepal_length":5.8,"sepal_width":3.0,"petal_length":4.2,"petal_width":1.3}',
        },
      },
      required: ['features_json'],
    },
    outputSchema: {
      type: 'object',
      description: 'Predicted target value, confidence score, and standardized feature vector.',
    },
  },
  {
    name: 'ml_detect_anomalies',
    category: 'ml',
    description: 'Runs Isolation Forest anomaly detection on a dataset and flags top anomalous records.',
    permission: 'workspace_write',
    timeoutMs: 10000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          default: 'housing_prices',
        },
        contamination: {
          type: 'number',
          description: 'Expected outlier proportion (0.02 - 0.45)',
          default: 0.1,
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Persisted Isolation Forest model, anomaly count, and top anomalous rows.',
    },
  },
  {
    name: 'ml_cluster_dataset',
    category: 'ml',
    description: 'Clusters dataset rows using K-Means, DBSCAN, or Hierarchical Agglomerative clustering with silhouette evaluation.',
    permission: 'workspace_write',
    timeoutMs: 10000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          default: 'iris_species',
        },
        algorithm: {
          type: 'string',
          description: 'Clustering algorithm',
          enum: ['kmeans_clustering', 'dbscan_clustering', 'hierarchical_clustering'],
          default: 'kmeans_clustering',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Cluster counts, silhouette score, inertia, and model ID.',
    },
  },
  {
    name: 'ml_feature_importance',
    category: 'ml',
    description: 'Extracts normalized feature importance weights for a trained estimator.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        model_id: {
          type: 'string',
          description: 'Trained model ID (defaults to latest model)',
          default: '',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Ranked feature importance weights.',
    },
  },
  {
    name: 'feature_importance_analysis',
    category: 'ml',
    description: 'Extracts normalized feature importance weights for a trained estimator (alias of ml_feature_importance).',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        model_id: {
          type: 'string',
          description: 'Trained model ID (defaults to latest model)',
          default: '',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Ranked feature importance scores.',
    },
  },
  {
    name: 'ml_list_models',
    category: 'ml',
    description: 'Lists all versioned ML models persisted in the Model Registry.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Versioned model artifacts and primary metrics.',
    },
  },
  {
    name: 'ml_model_registry',
    category: 'ml',
    description: 'Lists persisted ML models in the registry (alias of ml_list_models).',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Registered model artifacts, metrics, and training durations.',
    },
  },
  {
    name: 'ml_get_model_details',
    category: 'ml',
    description: 'Returns complete metadata, version, training configuration, feature importance, and metrics for a specific model.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        model_id: {
          type: 'string',
          description: 'Model ID to inspect',
          default: '',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Full model card, metrics, confusion matrix, and training configuration.',
    },
  },

  // F. Data Science Tools
  {
    name: 'dataset_profiler',
    category: 'data_science',
    description: 'Profiles rows, columns, types, missing counts, duplicates, IQR outliers, and Pearson correlations.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'housing_prices',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Full dataset profile including IQR outliers and duplicate count.',
    },
  },
  {
    name: 'missing_value_analyzer',
    category: 'data_science',
    description: 'Inspects per-column null counts, completeness ratios, and recommended imputation strategies.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'housing_prices',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Per-column missing value counts and imputation recommendations.',
    },
  },
  {
    name: 'duplicate_detector',
    category: 'data_science',
    description: 'Scans a registered dataset for exact duplicate rows and returns matching row indices.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'iris_species',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Duplicate count and row index list.',
    },
  },
  {
    name: 'data_preprocessing',
    category: 'data_science',
    description: 'Applies missing-value imputation, optional duplicate removal, and optional IQR outlier clipping.',
    permission: 'workspace_write',
    timeoutMs: 8000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'housing_prices',
        },
        strategy: {
          type: 'string',
          description: 'Missing-value strategy',
          enum: ['mean', 'median', 'drop'],
          default: 'mean',
        },
        drop_duplicates: {
          type: 'boolean',
          description: 'Remove exact duplicate rows',
          default: true,
        },
        clip_outliers: {
          type: 'boolean',
          description: 'Clip numeric outliers to IQR bounds',
          default: false,
        },
      },
      required: ['dataset_id', 'strategy'],
    },
    outputSchema: {
      type: 'object',
      description: 'Preprocessing summary with counts of imputed values, removed duplicates, and clipped outliers.',
    },
  },
  {
    name: 'exploratory_data_analysis',
    category: 'data_science',
    description: 'Generates numeric histograms, outlier summaries, and ranked feature correlations for EDA.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'housing_prices',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Histogram distributions, outliers, and top correlations.',
    },
  },
  {
    name: 'statistical_analysis',
    category: 'data_science',
    description: 'Computes mean, median, standard deviation, min/max, quartiles, and Pearson coefficients.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'iris_species',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Numeric statistical moments and correlation pairs.',
    },
  },
  {
    name: 'dataset_information',
    category: 'data_science',
    description: 'Computes row/column counts, data types, missing value analysis, descriptive statistics, and top Pearson correlations.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'housing_prices',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Column statistics, missing counts, and correlation pairs.',
    },
  },
  {
    name: 'correlation_analysis',
    category: 'data_science',
    description: 'Extracts top pairwise Pearson feature correlations for a selected dataset.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        dataset_id: {
          type: 'string',
          description: 'Dataset identifier',
          enum: ['iris_species', 'housing_prices', 'customer_churn'],
          default: 'housing_prices',
        },
      },
      required: ['dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Ranked feature correlation pairs.',
    },
  },

  // G. AI Tools (Live Server-Side Gemini API)
  {
    name: 'llm_generate',
    category: 'ai',
    description: 'Generates a response using the active Gemini provider through the server-side @google/genai Interactions API.',
    permission: 'read_only',
    timeoutMs: 25000,
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Natural language prompt for the active LLM',
          default: 'Explain how Reciprocal Rank Fusion improves hybrid RAG retrieval in 3 concise sentences.',
        },
      },
      required: ['prompt'],
    },
    outputSchema: {
      type: 'object',
      description: 'Generated text response and model metadata.',
    },
  },
  {
    name: 'llm_summarize',
    category: 'ai',
    description: 'Summarizes technical text into concise executive bullet points using the active Gemini model.',
    permission: 'read_only',
    timeoutMs: 25000,
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Input text to summarize',
          default: 'Model Context Protocol (MCP) standardizes how AI clients discover and invoke external tools, resources, and prompts over structured JSON-RPC 2.0 transports such as stdio and Streamable HTTP.',
        },
      },
      required: ['text'],
    },
    outputSchema: {
      type: 'object',
      description: 'Structured summary output.',
    },
  },
  {
    name: 'llm_classify',
    category: 'ai',
    description: 'Classifies a text input into one of the provided comma-separated categories.',
    permission: 'read_only',
    timeoutMs: 25000,
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Text to classify',
          default: 'How do I fix high memory usage during ChromaDB batch embedding ingestion?',
        },
        labels: {
          type: 'string',
          description: 'Comma-separated target labels',
          default: 'system_ops, rag_pipeline, ml_training, security',
        },
      },
      required: ['text', 'labels'],
    },
    outputSchema: {
      type: 'object',
      description: 'Predicted class label and brief justification.',
    },
  },

  // H. RAG Tools
  {
    name: 'rag_list_documents',
    category: 'rag',
    description: 'Lists all indexed documents, collections, chunk counts, and security scan status in the RAG vector store.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Document inventory and chunk totals.',
    },
  },
  {
    name: 'rag_search',
    category: 'rag',
    description: 'Executes hybrid retrieval (Semantic Vector + BM25 RRF + Reranking) over indexed knowledge chunks.',
    permission: 'read_only',
    timeoutMs: 10000,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Natural-language search query',
          default: 'How does ML-MCP HUB prevent prompt injection and path traversal?',
        },
        top_k: {
          type: 'number',
          description: 'Number of reranked chunks to retrieve (1-8)',
          default: 3,
        },
      },
      required: ['query'],
    },
    outputSchema: {
      type: 'object',
      description: 'Ranked chunks with semantic, BM25, hybrid, and rerank scores.',
    },
  },
  {
    name: 'rag_query',
    category: 'rag',
    description: 'Runs full Hybrid RAG pipeline: query rewriting, hybrid search, reranking, and grounded Gemini synthesis with citations.',
    permission: 'read_only',
    timeoutMs: 25000,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Question to answer using indexed knowledge base documents',
          default: 'What are the 6 architectural layers of ML-MCP HUB?',
        },
        top_k: {
          type: 'number',
          description: 'Context chunks to pass to the LLM',
          default: 4,
        },
      },
      required: ['query'],
    },
    outputSchema: {
      type: 'object',
      description: 'Grounded response, confidence score, and structured document/chunk citations.',
    },
  },
  {
    name: 'embedding_generation',
    category: 'rag',
    description: 'Generates dense embeddings for supplied text via gemini-embedding-2 (3072d) or local fallback.',
    permission: 'read_only',
    timeoutMs: 15000,
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Input text to embed into dense vector representation',
          default: 'Hybrid RAG combines cosine similarity with BM25 lexical matching.',
        },
      },
      required: ['text'],
    },
    outputSchema: {
      type: 'object',
      description: 'Embedding provider, vector dimensions, L2 norm, and sample vector preview.',
    },
  },
  {
    name: 'vector_database_search',
    category: 'rag',
    description: 'Queries persistent vector index with optional collection metadata filter and inspects vector store health.',
    permission: 'read_only',
    timeoutMs: 10000,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Semantic search query',
          default: 'ChromaDB HNSW vector persistence',
        },
        collection: {
          type: 'string',
          description: 'Collection metadata filter ("all" or specific collection name)',
          default: 'all',
        },
        top_k: {
          type: 'number',
          description: 'Top chunks to return',
          default: 3,
        },
      },
      required: ['query'],
    },
    outputSchema: {
      type: 'object',
      description: 'Collection filter results and vector dimension telemetry.',
    },
  },
  {
    name: 'rag_collection_statistics',
    category: 'rag',
    description: 'Returns vector index statistics grouped by collection including total chunks, tokens, and sanitized injection alerts.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Per-collection chunk and document counts.',
    },
  },

  // I. Basic Utilities, Parsing, Restricted Python Execution & Advanced Reports
  {
    name: 'calculator',
    category: 'python',
    description: 'Evaluates arithmetic and scientific math expressions safely using a recursive-descent parser (no eval).',
    permission: 'read_only',
    timeoutMs: 2000,
    inputSchema: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: 'Math expression (supports +, -, *, /, ^, sqrt, sin, cos, log, pow, pi)',
          default: 'sqrt(144) + pow(2, 5) / 4',
        },
      },
      required: ['expression'],
    },
    outputSchema: {
      type: 'object',
      description: 'Evaluated numeric result.',
    },
  },
  {
    name: 'date_and_time',
    category: 'system',
    description: 'Returns current UTC/local timestamps, ISO-8601 strings, UNIX epoch seconds, and system timezone.',
    permission: 'read_only',
    timeoutMs: 2000,
    inputSchema: {
      type: 'object',
      properties: {
        timezone: {
          type: 'string',
          description: 'Optional IANA timezone (e.g. UTC, America/Los_Angeles)',
          default: 'UTC',
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Formatted timestamps and timezone metadata.',
    },
  },
  {
    name: 'text_summarizer',
    category: 'ai',
    description: 'Produces a deterministic extractive summary with word-compression stats.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Input passage to summarize',
          default: 'ML-MCP HUB integrates modular MCP tools, ChromaDB hybrid RAG retrieval, and Scikit-learn training workflows inside a unified workspace.',
        },
        max_sentences: {
          type: 'number',
          description: 'Maximum sentences in summary (1-8)',
          default: 2,
        },
      },
      required: ['text'],
    },
    outputSchema: {
      type: 'object',
      description: 'Extractive summary and compression counts.',
    },
  },
  {
    name: 'text_converter',
    category: 'files',
    description: 'Transforms text between uppercase, lowercase, title_case, snake_case, camel_case, and base64 encodings.',
    permission: 'read_only',
    timeoutMs: 2000,
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Input text',
          default: 'ML MCP Hub Workspace',
        },
        operation: {
          type: 'string',
          description: 'Transformation mode',
          enum: ['uppercase', 'lowercase', 'title_case', 'snake_case', 'camel_case', 'base64_encode', 'base64_decode', 'reverse'],
          default: 'snake_case',
        },
      },
      required: ['text', 'operation'],
    },
    outputSchema: {
      type: 'object',
      description: 'Converted text and character/word counts.',
    },
  },
  {
    name: 'csv_reader',
    category: 'files',
    description: 'Reads a CSV file inside sandbox_workspace or inspects a registered ML dataset schema and sample rows.',
    permission: 'read_only',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        path_or_dataset_id: {
          type: 'string',
          description: 'Relative sandbox CSV path or registered dataset ID',
          default: 'iris_species',
        },
        limit: {
          type: 'number',
          description: 'Maximum sample rows to preview',
          default: 5,
        },
      },
      required: ['path_or_dataset_id'],
    },
    outputSchema: {
      type: 'object',
      description: 'Parsed CSV columns, row count, and preview rows.',
    },
  },
  {
    name: 'json_parser',
    category: 'files',
    description: 'Validates JSON strings, analyzes top-level structure, and optionally extracts a dot-separated field path.',
    permission: 'read_only',
    timeoutMs: 2000,
    inputSchema: {
      type: 'object',
      properties: {
        json_text: {
          type: 'string',
          description: 'Raw JSON string to validate and inspect',
          default: '{"hub":"ML-MCP-HUB","layers":6,"providers":["gemini","ollama","openai"]}',
        },
        key_path: {
          type: 'string',
          description: 'Optional dot-separated key path to extract',
          default: '',
        },
      },
      required: ['json_text'],
    },
    outputSchema: {
      type: 'object',
      description: 'Validation flag, root type, key list, and extracted value.',
    },
  },
  {
    name: 'python_execute_restricted',
    category: 'python',
    description: 'Executes an AST-validated safe Python snippet inside isolated python3 -I mode confined to sandbox_workspace with a 3s timeout.',
    permission: 'automation_restricted',
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'Pure algorithmic Python code (blocks os, sys, subprocess, open, eval, exec, socket)',
          default: 'import math\nvals = [2, 4, 4, 4, 5, 5, 7, 9]\nmean = sum(vals)/len(vals)\nstd = math.sqrt(sum((x-mean)**2 for x in vals)/len(vals))\nprint(f"mean={mean}, std={std:.3f}")',
        },
      },
      required: ['code'],
    },
    outputSchema: {
      type: 'object',
      description: 'Isolated stdout, stderr, and static safety verification result.',
    },
  },
  {
    name: 'report_generation',
    category: 'advanced',
    description: 'Generates a structured Markdown engineering report combining system health, RAG stats, and ML model metrics.',
    permission: 'workspace_write',
    timeoutMs: 8000,
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Report title',
          default: 'ML-MCP HUB Operational Snapshot',
        },
        save_to_sandbox: {
          type: 'boolean',
          description: 'Save generated report Markdown inside sandbox_workspace/reports/',
          default: true,
        },
      },
      required: [],
    },
    outputSchema: {
      type: 'object',
      description: 'Generated Markdown report and optional sandbox file path.',
    },
  },
  {
    name: 'ai_agent_execution',
    category: 'advanced',
    description: 'Executes a bounded, read-only multi-step planning analysis combining system diagnostics and RAG knowledge.',
    permission: 'read_only',
    timeoutMs: 25000,
    inputSchema: {
      type: 'object',
      properties: {
        objective: {
          type: 'string',
          description: 'Analytical task for the bounded agent workflow',
          default: 'Audit current system headroom and recommend optimal RAG chunking and local Ollama model sizing.',
        },
      },
      required: ['objective'],
    },
    outputSchema: {
      type: 'object',
      description: 'Multi-step agent trace and final synthesized recommendation.',
    },
  },
];

export const SEED_RAG_DOCUMENTS = [
  {
    id: 'doc_arch_spec',
    title: 'ML-MCP HUB Core Architecture Specification',
    filename: 'ml_mcp_hub_architecture.md',
    format: 'md' as const,
    collection: 'architecture',
    content: `ML-MCP HUB System Architecture Specification

ML-MCP HUB is organized into six strict, decoupled layers so that the Model Context Protocol (MCP) server, FastAPI dashboard backend, RAG engine, and ML engine can evolve independently without tight coupling.

1. Client Layer: Includes MCP-compatible AI clients (Claude Desktop, VS Code Copilot/Cline, local LLM agents) communicating via stdio or Streamable HTTP JSON-RPC 2.0, alongside the React + Vite + TypeScript operational dashboard.

2. MCP Server Layer: Implements the official Python MCP SDK server, dynamic modular Tool Registry, JSON Schema input/output validation via Pydantic v2, Permission Gate, Timeout Executor, and structured audit logging. Developers add new tools by dropping a module into backend/app/mcp_server/tools/<category>/ and registering it without touching core server code.

3. Independent RAG Layer: Built independently under backend/app/rag/ so both MCP tools and FastAPI REST endpoints share identical ingestion, PyMuPDF/python-docx extraction, sentence-aware chunking, Sentence-Transformers / Gemini embeddings, ChromaDB persistent vector storage, BM25 + Cosine Reciprocal Rank Fusion (RRF) hybrid retrieval, cross-encoder reranking, and citation generation.

4. Machine Learning & Data Science Engine: Encapsulates Pandas/NumPy data cleaning, missing-value imputation, Pearson correlation analysis, Scikit-learn model training, lazy Joblib artifact loading (preventing RAM exhaustion), evaluation metrics, and real-time inference.

5. System Integration Layer: Exposes controlled access to Windows 11 hardware telemetry via psutil (CPU, RAM, disk, network, processes), path-confined file operations, allowlisted application launching, and guarded automation tools controlled by a global Kill Switch.

6. Storage Layer: Persists execution logs and metadata in SQLite, dense embeddings in ChromaDB, source files in knowledge_base/documents/, datasets in datasets/, and serialized estimators in models/.`,
  },
  {
    id: 'doc_rag_pipeline',
    title: 'Advanced Hybrid RAG & Reranking Technical Guide',
    filename: 'hybrid_rag_pipeline_guide.md',
    format: 'md' as const,
    collection: 'rag_design',
    content: `Advanced Hybrid RAG Pipeline & Hallucination Reduction

Standard single-vector semantic search frequently misses exact identifiers, error codes, dependency versions, and acronyms. ML-MCP HUB solves this with a 10-stage Hybrid RAG pipeline:

Stage 1-4 (Ingestion): Uploaded PDF, DOCX, Markdown, TXT, and CSV files undergo clean text extraction, Unicode normalization, and sentence-aware recursive chunking with configurable chunk_size (default 512 chars) and chunk_overlap (default 80 chars). Each chunk preserves source document ID, filename, collection, chunk index, and estimated page number.

Stage 5-6 (Hybrid Retrieval): Incoming queries are normalized and expanded via query rewriting. The retriever executes parallel Dense Vector Semantic Search (ChromaDB / BGE or Gemini Embedding 2) and Sparse Lexical BM25 Search, fusing the ranked lists via Reciprocal Rank Fusion (RRF) with k=40.

Stage 7-8 (Cross-Encoder Reranking & Prompt-Injection Defense): Top hybrid candidates are re-scored by a cross-encoder reranker (ms-marco-MiniLM-L-6-v2 locally or pairwise relevance scoring) to maximize precision at top-k. All retrieved text is treated strictly as untrusted data: prompt-injection patterns are detected and redacted, and chunks are wrapped in explicit <retrieved_context> XML boundaries before LLM synthesis.

Stage 9-10 (Grounded Synthesis & Citations): The selected LLM (Ollama local, Google Gemini, or OpenAI) answers strictly from verified context chunks and outputs inline [1], [2] source references tied to exact document names and page/chunk coordinates.`,
  },
  {
    id: 'doc_security_policy',
    title: 'Security Boundaries & Permission Management Standard',
    filename: 'security_permissions_policy.md',
    format: 'md' as const,
    collection: 'security',
    content: `ML-MCP HUB Security Boundaries & Permission Model

Security is enforced from Phase 1 before any automation or file-modification tools are enabled. Every MCP tool declares an explicit permission tier:

- read_only: Safe observational tools (system_info, cpu_usage, memory_usage, rag_search, dataset_information). Allowed by default with strict execution timeouts.
- workspace_write: Controlled mutations restricted strictly to configured directories (sandbox_workspace, models/, knowledge_base/). Every file path is resolved with canonical path checks to block directory traversal (../ escapes).
- automation_restricted: Desktop and browser automation tools (open_application, open_website, keyboard/mouse automation). Governed by an explicit allowlist AND an instant Automation Kill Switch that immediately blocks execution when active.
- elevated_destructive: Destructive file deletions or system changes. Disabled by default and requires explicit per-call operator confirmation.

Shell execution policy: Arbitrary shell commands (os.system, subprocess with shell=True, eval, exec) are strictly prohibited by default. API keys (GEMINI_API_KEY, OPENAI_API_KEY) reside exclusively in server-side environment variables (.env) and are never serialized to the React frontend or browser storage.`,
  },
  {
    id: 'doc_ml_engine_guide',
    title: 'ML-MCP HUB Machine Learning Engine & Student Performance Guide',
    filename: 'ml_engine_and_automl_guide.md',
    format: 'md' as const,
    collection: 'ml_docs',
    content: `ML-MCP HUB Machine Learning Engine, AutoML & Student Performance Methodology

1. Leakage-Free Preprocessing & AutoML Pipeline:
Every supervised model splits data into stratified train and held-out test partitions BEFORE computing scalers, one-hot categorical encoders, or TF-IDF vocabularies. When class imbalance exceeds 1.5x, inverse-frequency sample weights (balanced mode) prevent minority-class collapse. Ambiguous numeric integer targets (<= 6 distinct integers) require explicit user confirmation prior to AutoML model selection.

2. Supported Algorithms & Tasks:
- Classification: Logistic Regression, Decision Tree Classifier, Random Forest Classifier, KNN Classifier, and Linear SVM. Evaluated strictly with Accuracy, Macro Precision, Macro Recall, Macro F1, Cross-Validation Score, and Confusion Matrix.
- Regression: Linear Regression, Decision Tree Regressor, and Random Forest Regressor. Evaluated strictly with R², RMSE, MSE, and MAE.
- Clustering: K-Means, DBSCAN, and Hierarchical Agglomerative clustering. Evaluated with Silhouette Score, Inertia, Cluster Count, and Noise Points.
- Anomaly Detection: Isolation Forest constructs random binary partition trees and computes normalized path-length anomaly scores s(x, n) = 2^(-E(h(x)) / c(n)) to flag outliers without supervision.
- Text Classification: TF-IDF Vectorizer paired with Laplace-smoothed Multinomial Naive Bayes classifies raw text columns directly into target labels.

3. Student Performance Demonstration Dataset (student_performance):
The built-in demonstration dataset models academic outcomes across 24 synthetic student profiles with 4 predictive features (study_hours, attendance_pct, previous_marks, assignment_score) and 3 balanced target classes (high, medium, low) for performance_category. Decision Tree and Random Forest classifiers are compared on held-out accuracy, macro F1, and feature importance weights, showing how study hours and previous marks interact with attendance and assignment completion.`,
  },
];

const IRIS_CSV = `sepal_length,sepal_width,petal_length,petal_width,species
5.1,3.5,1.4,0.2,setosa
4.9,3.0,1.4,0.2,setosa
4.7,3.2,1.3,0.2,setosa
5.0,3.6,1.4,0.2,setosa
5.4,3.9,1.7,0.4,setosa
4.6,3.4,1.4,0.3,setosa
5.0,3.4,1.5,0.2,setosa
4.4,2.9,1.4,0.2,setosa
5.2,3.5,1.5,0.2,setosa
4.8,3.4,1.6,0.2,setosa
5.4,3.7,1.5,0.2,setosa
4.8,3.0,1.4,0.1,setosa
7.0,3.2,4.7,1.4,versicolor
6.4,3.2,4.5,1.5,versicolor
6.9,3.1,4.9,1.5,versicolor
5.5,2.3,4.0,1.3,versicolor
6.5,2.8,4.6,1.5,versicolor
5.7,2.8,4.5,1.3,versicolor
6.3,3.3,4.7,1.6,versicolor
5.8,2.7,4.1,1.0,versicolor
6.1,2.9,4.7,1.4,versicolor
5.6,2.9,3.6,1.3,versicolor
6.7,3.1,4.4,1.4,versicolor
5.9,3.0,4.2,1.5,versicolor
6.3,3.3,6.0,2.5,virginica
5.8,2.7,5.1,1.9,virginica
7.1,3.0,5.9,2.1,virginica
6.3,2.9,5.6,1.8,virginica
6.5,3.0,5.8,2.2,virginica
7.6,3.0,6.6,2.1,virginica
4.9,2.5,4.5,1.7,virginica
7.3,2.9,6.3,1.8,virginica
6.7,2.5,5.8,1.8,virginica
7.2,3.6,6.1,2.5,virginica
6.5,3.2,5.1,2.0,virginica
6.4,2.7,5.3,1.9,virginica`;

const HOUSING_CSV = `sqft,bedrooms,bathrooms,age_years,distance_km,price_usd
1200,2,1,22,14.5,215000
1450,3,2,15,10.2,278000
1680,3,2,12,8.4,324000
1950,3,2.5,8,6.1,389000
2200,4,2.5,5,5.0,442000
2550,4,3,3,4.2,515000
1100,2,1,30,18.0,188000
1380,3,1.5,19,12.1,252000
1820,3,2,10,7.5,356000
2100,4,2.5,7,6.0,418000
2400,4,3,4,4.8,485000
2850,5,3.5,2,3.5,579000
1520,3,2,,11.0,291000
1740,3,2,11,9.0,338000
2020,4,2.5,6,5.8,405000
2650,4,3,3,3.9,538000
1300,2,1.5,25,15.2,232000
1600,3,2,14,9.8,308000
2320,4,3,5,4.5,468000
3100,5,4,1,2.8,635000
1420,3,2,17,11.4,269000
1890,3,2.5,9,6.8,374000
2480,4,3,4,4.1,499000
2750,5,3.5,2,3.2,562000`;

const CHURN_CSV = `tenure_months,monthly_spend,support_tickets,usage_hours,churned
2,89.5,5,4.2,yes
4,94.0,4,5.1,yes
6,82.0,4,6.0,yes
3,99.0,6,3.5,yes
8,78.5,3,8.1,yes
5,91.0,5,4.8,yes
1,105.0,4,2.9,yes
7,85.0,3,7.2,yes
11,76.0,3,9.5,yes
9,88.0,4,6.4,yes
24,54.0,1,22.5,no
36,48.5,0,28.0,no
18,62.0,1,19.4,no
42,45.0,0,31.2,no
30,52.0,1,25.0,no
15,65.0,2,16.8,no
28,58.0,1,24.1,no
48,42.0,0,34.5,no
21,59.5,1,20.2,no
33,50.0,0,27.3,no
14,72.0,2,14.0,no
39,46.0,0,30.1,no
26,55.5,1,23.4,no
19,61.0,1,18.9,no`;

const STUDENT_PERFORMANCE_CSV = `study_hours,attendance_pct,previous_marks,assignment_score,performance_category
28,95,88,92,high
24,92,84,89,high
31,97,91,95,high
26,90,85,87,high
29,94,89,90,high
25,91,82,88,high
33,98,94,96,high
27,93,86,91,high
16,81,71,74,medium
18,84,74,76,medium
14,79,68,72,medium
19,85,75,78,medium
15,78,70,73,medium
17,82,72,75,medium
20,86,77,79,medium
13,76,66,70,medium
6,58,48,52,low
8,62,53,55,low
5,54,44,49,low
9,64,55,58,low
4,50,42,46,low
7,60,51,54,low
10,66,57,60,low
6,55,49,51,low`;

const SUPPORT_TICKETS_CSV = `text,category
Vector embedding upload failed with ChromaDB dimension mismatch error,rag_pipeline
Hybrid search BM25 retrieval returns zero chunks for PDF document,rag_pipeline
Document chunking overlap size causes duplicate context citations in RAG,rag_pipeline
Semantic vector retriever cosine similarity threshold blocks RAG query matches,rag_pipeline
ChromaDB collection metadata filter ignored during RAG document search,rag_pipeline
Cross encoder reranker latency spikes on large RAG knowledge base PDF,rag_pipeline
Vector store embedding indexing failed on empty document chunk payload,rag_pipeline
Semantic search citations missing from RAG retrieval context response,rag_pipeline
Random forest classifier model accuracy dropped after missing value imputation,ml_training
Decision tree regression model overfitting on small validation dataset split,ml_training
Isolation forest anomaly detection model flagged normal dataset telemetry,ml_training
Linear regression RMSE evaluation stays high before feature scaling,ml_training
AutoML cross validation failed on imbalanced target dataset distribution,ml_training
Confusion matrix evaluation shows precision recall tradeoff on classification model,ml_training
Scikit learn model training pipeline rejected dataset with constant feature,ml_training
Dataset feature importance ranking unstable during cross validation training,ml_training
Directory traversal escape attempt blocked by canonical sandbox path guard,security
Automation kill switch blocked unauthorized application launch call,security
Prompt injection directive inside document sanitized before LLM context,security
Restricted Python sandbox execution rejected os system and eval calls,security
Server side environment API key leak check passed security audit,security
Canonical path guard validation rejected escape outside sandbox directory,security
Unauthorized destructive command blocked by MCP permission sandbox policy,security
Prompt injection attack flagged and redacted during security scan,security`;

export function createSeedDatasets(): ParsedDataset[] {
  const iris = parseCsvText(IRIS_CSV);
  const housing = parseCsvText(HOUSING_CSV);
  const churn = parseCsvText(CHURN_CSV);
  const studentPerf = parseCsvText(STUDENT_PERFORMANCE_CSV);
  const supportTickets = parseCsvText(SUPPORT_TICKETS_CSV);

  return [
    {
      id: 'iris_species',
      name: 'Iris Botanical Classification',
      description: 'Classic 3-class botanical measurements dataset for multi-class classification benchmarking.',
      taskType: 'classification',
      defaultTarget: 'species',
      headers: iris.headers,
      rows: iris.rows,
    },
    {
      id: 'housing_prices',
      name: 'Metro Housing Valuation',
      description: 'Residential property regression dataset with a missing value for cleaning pipeline verification.',
      taskType: 'regression',
      defaultTarget: 'price_usd',
      headers: housing.headers,
      rows: housing.rows,
    },
    {
      id: 'customer_churn',
      name: 'SaaS Subscription Churn',
      description: 'Customer tenure, spend, support tickets, and usage telemetry for binary churn prediction.',
      taskType: 'classification',
      defaultTarget: 'churned',
      headers: churn.headers,
      rows: churn.rows,
    },
    {
      id: 'support_tickets_text',
      name: 'Engineering Support Ticket Corpus',
      description: 'Labeled technical support text dataset for TF-IDF + Multinomial Naive Bayes text classification.',
      taskType: 'text_classification',
      defaultTarget: 'category',
      headers: supportTickets.headers,
      rows: supportTickets.rows,
    },
    {
      id: 'student_performance',
      name: 'Student Performance Prediction (Demo)',
      description: 'Dedicated demonstration dataset predicting academic performance_category from study hours, attendance, previous marks, and assignment scores.',
      taskType: 'classification',
      defaultTarget: 'performance_category',
      isDemo: true,
      headers: studentPerf.headers,
      rows: studentPerf.rows,
    },
  ];
}
