# AWS WAF Configuration for ECS Fargate ALB
## Defense-in-Depth Security for TypeScript Type Bypass Protection (cz-ts-1014)

This document describes the AWS WAF configuration required to protect the ECS Fargate application from type-bypass exploits and injection attacks at the Application Load Balancer level.

## Overview

The application implements a two-layer defense strategy:
1. **Application Layer**: TypeScript runtime validation with Zod schemas and input sanitization
2. **Infrastructure Layer**: AWS WAF rules on the ALB to block malicious payloads before they reach containers

## AWS WAF Web ACL Configuration

### 1. Create Web ACL

```bash
aws wafv2 create-web-acl \
  --name typescript-mono-waf \
  --scope REGIONAL \
  --region us-east-1 \
  --default-action Allow={} \
  --rules file://waf-rules.json \
  --visibility-config SampledRequestsEnabled=true,CloudWatchMetricsEnabled=true,MetricName=TypeScriptMonoWAF
```

### 2. WAF Rules Configuration

Create `waf-rules.json` with the following rules:

```json
[
  {
    "Name": "BlockXSSAttacks",
    "Priority": 1,
    "Statement": {
      "XssMatchStatement": {
        "FieldToMatch": {
          "AllQueryArguments": {}
        },
        "TextTransformations": [
          {
            "Priority": 0,
            "Type": "URL_DECODE"
          },
          {
            "Priority": 1,
            "Type": "HTML_ENTITY_DECODE"
          }
        ]
      }
    },
    "Action": {
      "Block": {
        "CustomResponse": {
          "ResponseCode": 403,
          "CustomResponseBodyKey": "xss-blocked"
        }
      }
    },
    "VisibilityConfig": {
      "SampledRequestsEnabled": true,
      "CloudWatchMetricsEnabled": true,
      "MetricName": "BlockXSSAttacks"
    }
  },
  {
    "Name": "BlockSQLInjection",
    "Priority": 2,
    "Statement": {
      "SqliMatchStatement": {
        "FieldToMatch": {
          "AllQueryArguments": {}
        },
        "TextTransformations": [
          {
            "Priority": 0,
            "Type": "URL_DECODE"
          }
        ]
      }
    },
    "Action": {
      "Block": {
        "CustomResponse": {
          "ResponseCode": 403,
          "CustomResponseBodyKey": "sqli-blocked"
        }
      }
    },
    "VisibilityConfig": {
      "SampledRequestsEnabled": true,
      "CloudWatchMetricsEnabled": true,
      "MetricName": "BlockSQLInjection"
    }
  },
  {
    "Name": "RateLimitPerIP",
    "Priority": 3,
    "Statement": {
      "RateBasedStatement": {
        "Limit": 2000,
        "AggregateKeyType": "IP"
      }
    },
    "Action": {
      "Block": {
        "CustomResponse": {
          "ResponseCode": 429,
          "CustomResponseBodyKey": "rate-limit-exceeded"
        }
      }
    },
    "VisibilityConfig": {
      "SampledRequestsEnabled": true,
      "CloudWatchMetricsEnabled": true,
      "MetricName": "RateLimitPerIP"
    }
  },
  {
    "Name": "BlockInvalidTokenFormat",
    "Priority": 4,
    "Statement": {
      "RegexMatchStatement": {
        "RegexString": "[^a-zA-Z0-9._-]",
        "FieldToMatch": {
          "SingleHeader": {
            "Name": "authorization"
          }
        },
        "TextTransformations": [
          {
            "Priority": 0,
            "Type": "NONE"
          }
        ]
      }
    },
    "Action": {
      "Block": {
        "CustomResponse": {
          "ResponseCode": 403,
          "CustomResponseBodyKey": "invalid-token"
        }
      }
    },
    "VisibilityConfig": {
      "SampledRequestsEnabled": true,
      "CloudWatchMetricsEnabled": true,
      "MetricName": "BlockInvalidTokenFormat"
    }
  },
  {
    "Name": "AWSManagedRulesCommonRuleSet",
    "Priority": 5,
    "Statement": {
      "ManagedRuleGroupStatement": {
        "VendorName": "AWS",
        "Name": "AWSManagedRulesCommonRuleSet"
      }
    },
    "OverrideAction": {
      "None": {}
    },
    "VisibilityConfig": {
      "SampledRequestsEnabled": true,
      "CloudWatchMetricsEnabled": true,
      "MetricName": "AWSManagedRulesCommonRuleSet"
    }
  },
  {
    "Name": "AWSManagedRulesKnownBadInputsRuleSet",
    "Priority": 6,
    "Statement": {
      "ManagedRuleGroupStatement": {
        "VendorName": "AWS",
        "Name": "AWSManagedRulesKnownBadInputsRuleSet"
      }
    },
    "OverrideAction": {
      "None": {}
    },
    "VisibilityConfig": {
      "SampledRequestsEnabled": true,
      "CloudWatchMetricsEnabled": true,
      "MetricName": "AWSManagedRulesKnownBadInputsRuleSet"
    }
  }
]
```

### 3. Associate WAF with ALB

```bash
# Get the ALB ARN
ALB_ARN=$(aws elbv2 describe-load-balancers \
  --names typescript-mono-alb \
  --query 'LoadBalancers[0].LoadBalancerArn' \
  --output text)

# Get the Web ACL ARN
WEB_ACL_ARN=$(aws wafv2 list-web-acls \
  --scope REGIONAL \
  --region us-east-1 \
  --query "WebACLs[?Name=='typescript-mono-waf'].ARN" \
  --output text)

# Associate WAF with ALB
aws wafv2 associate-web-acl \
  --web-acl-arn $WEB_ACL_ARN \
  --resource-arn $ALB_ARN \
  --region us-east-1
```

## Custom Response Bodies

Create custom response bodies for blocked requests:

```bash
# XSS Blocked Response
aws wafv2 put-custom-response-body \
  --scope REGIONAL \
  --region us-east-1 \
  --custom-response-body-key xss-blocked \
  --content-type APPLICATION_JSON \
  --content '{"error":"XSS attack detected and blocked","code":"WAF_XSS_BLOCKED"}'

# SQL Injection Blocked Response
aws wafv2 put-custom-response-body \
  --scope REGIONAL \
  --region us-east-1 \
  --custom-response-body-key sqli-blocked \
  --content-type APPLICATION_JSON \
  --content '{"error":"SQL injection attempt detected and blocked","code":"WAF_SQLI_BLOCKED"}'

# Rate Limit Exceeded Response
aws wafv2 put-custom-response-body \
  --scope REGIONAL \
  --region us-east-1 \
  --custom-response-body-key rate-limit-exceeded \
  --content-type APPLICATION_JSON \
  --content '{"error":"Rate limit exceeded","code":"WAF_RATE_LIMIT"}'

# Invalid Token Response
aws wafv2 put-custom-response-body \
  --scope REGIONAL \
  --region us-east-1 \
  --custom-response-body-key invalid-token \
  --content-type APPLICATION_JSON \
  --content '{"error":"Invalid token format","code":"WAF_INVALID_TOKEN"}'
```

## CloudWatch Monitoring

### Create CloudWatch Dashboard

```bash
aws cloudwatch put-dashboard \
  --dashboard-name TypeScriptMonoWAF \
  --dashboard-body file://waf-dashboard.json
```

### Dashboard Configuration (`waf-dashboard.json`)

```json
{
  "widgets": [
    {
      "type": "metric",
      "properties": {
        "metrics": [
          ["AWS/WAFV2", "BlockedRequests", {"stat": "Sum"}],
          [".", "AllowedRequests", {"stat": "Sum"}]
        ],
        "period": 300,
        "stat": "Sum",
        "region": "us-east-1",
        "title": "WAF Request Status",
        "yAxis": {
          "left": {
            "min": 0
          }
        }
      }
    },
    {
      "type": "metric",
      "properties": {
        "metrics": [
          ["AWS/WAFV2", "BlockXSSAttacks", {"stat": "Sum"}],
          [".", "BlockSQLInjection", {"stat": "Sum"}],
          [".", "RateLimitPerIP", {"stat": "Sum"}],
          [".", "BlockInvalidTokenFormat", {"stat": "Sum"}]
        ],
        "period": 300,
        "stat": "Sum",
        "region": "us-east-1",
        "title": "WAF Rules Triggered",
        "yAxis": {
          "left": {
            "min": 0
          }
        }
      }
    }
  ]
}
```

## CloudWatch Alarms

### Create Alarms for Security Events

```bash
# Alarm for high XSS attack rate
aws cloudwatch put-metric-alarm \
  --alarm-name typescript-mono-high-xss-attacks \
  --alarm-description "Alert when XSS attacks exceed threshold" \
  --metric-name BlockXSSAttacks \
  --namespace AWS/WAFV2 \
  --statistic Sum \
  --period 300 \
  --threshold 100 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 2

# Alarm for high SQL injection attempts
aws cloudwatch put-metric-alarm \
  --alarm-name typescript-mono-high-sqli-attempts \
  --alarm-description "Alert when SQL injection attempts exceed threshold" \
  --metric-name BlockSQLInjection \
  --namespace AWS/WAFV2 \
  --statistic Sum \
  --period 300 \
  --threshold 50 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 2

# Alarm for rate limit violations
aws cloudwatch put-metric-alarm \
  --alarm-name typescript-mono-rate-limit-violations \
  --alarm-description "Alert when rate limit violations exceed threshold" \
  --metric-name RateLimitPerIP \
  --namespace AWS/WAFV2 \
  --statistic Sum \
  --period 300 \
  --threshold 1000 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 1
```

## Terraform Configuration (Alternative)

For infrastructure-as-code deployment, use the following Terraform configuration:

```hcl
# waf.tf

resource "aws_wafv2_web_acl" "typescript_mono" {
  name  = "typescript-mono-waf"
  scope = "REGIONAL"

  default_action {
    allow {}
  }

  rule {
    name     = "BlockXSSAttacks"
    priority = 1

    statement {
      xss_match_statement {
        field_to_match {
          all_query_arguments {}
        }

        text_transformation {
          priority = 0
          type     = "URL_DECODE"
        }

        text_transformation {
          priority = 1
          type     = "HTML_ENTITY_DECODE"
        }
      }
    }

    action {
      block {
        custom_response {
          response_code = 403
          custom_response_body_key = "xss-blocked"
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name               = "BlockXSSAttacks"
      sampled_requests_enabled  = true
    }
  }

  rule {
    name     = "RateLimitPerIP"
    priority = 3

    statement {
      rate_based_statement {
        limit              = 2000
        aggregate_key_type = "IP"
      }
    }

    action {
      block {
        custom_response {
          response_code = 429
          custom_response_body_key = "rate-limit-exceeded"
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name               = "RateLimitPerIP"
      sampled_requests_enabled  = true
    }
  }

  rule {
    name     = "AWSManagedRulesCommonRuleSet"
    priority = 5

    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesCommonRuleSet"
      }
    }

    override_action {
      none {}
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name               = "AWSManagedRulesCommonRuleSet"
      sampled_requests_enabled  = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name               = "TypeScriptMonoWAF"
    sampled_requests_enabled  = true
  }
}

resource "aws_wafv2_web_acl_association" "alb" {
  resource_arn = aws_lb.typescript_mono.arn
  web_acl_arn  = aws_wafv2_web_acl.typescript_mono.arn
}
```

## Testing WAF Rules

### Test XSS Protection

```bash
# This should be blocked by WAF
curl -X GET "https://your-alb-domain.com/api/data?input=<script>alert('xss')</script>" \
  -H "Content-Type: application/json"

# Expected response: 403 Forbidden with custom XSS blocked message
```

### Test SQL Injection Protection

```bash
# This should be blocked by WAF
curl -X GET "https://your-alb-domain.com/api/data?id=1' OR '1'='1" \
  -H "Content-Type: application/json"

# Expected response: 403 Forbidden with custom SQL injection blocked message
```

### Test Rate Limiting

```bash
# Send requests rapidly to trigger rate limit
for i in {1..2100}; do
  curl -X GET "https://your-alb-domain.com/api/health" &
done

# Expected: First 2000 requests succeed, subsequent requests get 429 Too Many Requests
```

## Logging and Monitoring

### Enable WAF Logging to S3

```bash
# Create S3 bucket for WAF logs
aws s3 mb s3://typescript-mono-waf-logs-${ACCOUNT_ID}

# Create bucket policy
cat > waf-logs-bucket-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AWSLogDeliveryWrite",
      "Effect": "Allow",
      "Principal": {
        "Service": "delivery.logs.amazonaws.com"
      },
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::typescript-mono-waf-logs-${ACCOUNT_ID}/*"
    }
  ]
}
EOF

aws s3api put-bucket-policy \
  --bucket typescript-mono-waf-logs-${ACCOUNT_ID} \
  --policy file://waf-logs-bucket-policy.json

# Enable WAF logging
aws wafv2 put-logging-configuration \
  --logging-configuration ResourceArn=$WEB_ACL_ARN,LogDestinationConfigs=arn:aws:s3:::typescript-mono-waf-logs-${ACCOUNT_ID}
```

### Query WAF Logs with Athena

```sql
-- Create Athena table for WAF logs
CREATE EXTERNAL TABLE waf_logs (
  timestamp bigint,
  formatversion int,
  webaclid string,
  terminatingruleid string,
  terminatingruletype string,
  action string,
  httpsourcename string,
  httpsourceid string,
  rulegrouplist array<struct<
    rulegroupid:string,
    terminatingrule:struct<
      ruleid:string,
      action:string
    >,
    nonterminatingmatchingrules:array<struct<
      ruleid:string,
      action:string
    >>,
    excludedrules:array<struct<
      ruleid:string
    >>
  >>,
  ratebasedrulelist array<struct<
    ratebasedruleid:string,
    limitkey:string,
    maxrateallowed:int
  >>,
  nonterminatingmatchingrules array<struct<
    ruleid:string,
    action:string
  >>,
  httprequest struct<
    clientip:string,
    country:string,
    headers:array<struct<
      name:string,
      value:string
    >>,
    uri:string,
    args:string,
    httpversion:string,
    httpmethod:string,
    requestid:string
  >
)
ROW FORMAT SERDE 'org.openx.data.jsonserde.JsonSerDe'
LOCATION 's3://typescript-mono-waf-logs-${ACCOUNT_ID}/';

-- Query blocked requests
SELECT 
  from_unixtime(timestamp/1000) as request_time,
  httprequest.clientip,
  httprequest.uri,
  terminatingruleid,
  action
FROM waf_logs
WHERE action = 'BLOCK'
ORDER BY timestamp DESC
LIMIT 100;
```

## Maintenance and Updates

### Regular Review Schedule

1. **Weekly**: Review CloudWatch metrics for blocked requests
2. **Monthly**: Analyze WAF logs for attack patterns
3. **Quarterly**: Update WAF rules based on new threat intelligence
4. **Annually**: Review and update rate limits based on traffic patterns

### Update WAF Rules

```bash
# Update existing rule
aws wafv2 update-web-acl \
  --name typescript-mono-waf \
  --scope REGIONAL \
  --region us-east-1 \
  --id <web-acl-id> \
  --lock-token <lock-token> \
  --rules file://updated-waf-rules.json
```

## Cost Optimization

- **Estimated Monthly Cost**: $5-10 for basic WAF rules + $0.60 per million requests
- **Optimization Tips**:
  - Use AWS Managed Rule Groups to reduce custom rule maintenance
  - Enable sampling for high-traffic applications
  - Use CloudWatch Logs Insights instead of full logging for cost savings

## Security Best Practices

1. **Defense in Depth**: WAF complements application-level validation, doesn't replace it
2. **Regular Updates**: Keep AWS Managed Rule Groups updated automatically
3. **Monitoring**: Set up CloudWatch alarms for unusual patterns
4. **Testing**: Regularly test WAF rules in staging environment
5. **Documentation**: Keep this configuration documented and version controlled

## References

- [AWS WAF Developer Guide](https://docs.aws.amazon.com/waf/latest/developerguide/)
- [AWS Managed Rules for AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/aws-managed-rule-groups.html)
- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
