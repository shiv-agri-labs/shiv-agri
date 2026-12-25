# Sourced by migrate.sh guard. Safe to run again: it only creates or updates its own resources.
ACC=$(aws sts get-caller-identity --query Account --output text) || die "AWS login"
RS=shivagri-budget-stop; RL=shivagri-weekly-cost; FN=shivagri-weekly-cost; FRESH=0
trust(){ echo "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"$1\"},\"Action\":\"sts:AssumeRole\",\"Condition\":{\"StringEquals\":{\"aws:SourceAccount\":\"$ACC\"}}}]}"; }
role(){ aws iam get-role --role-name "$1" >/dev/null 2>&1 || { aws iam create-role --role-name "$1" --assume-role-policy-document "$(trust "$2")" >/dev/null || die "role $1"; FRESH=1; }
  aws iam put-role-policy --role-name "$1" --policy-name access --policy-document "$3" || die "policy $1"; }
VIA='"Condition":{"ForAnyValue:StringEquals":{"aws:CalledVia":["ssm.amazonaws.com"]}}'; B="--region us-east-1 --account-id $ACC --budget-name $BUDGET_NAME"
if ! aws budgets describe-budget $B >/dev/null 2>&1; then need ALERT_TO; N=""
  for t in $((BUDGET/2)) $((BUDGET*3/4)) $((BUDGET*9/10)); do N="$N${N:+,}{\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":$t,\"ThresholdType\":\"ABSOLUTE_VALUE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$ALERT_TO\"}]}"; done
  aws budgets create-budget --region us-east-1 --account-id "$ACC" --notifications-with-subscribers "[$N]" --budget "{\"BudgetName\":\"$BUDGET_NAME\",\"BudgetLimit\":{\"Amount\":\"$BUDGET\",\"Unit\":\"USD\"},\"TimeUnit\":\"CUSTOM\",\"TimePeriod\":{\"Start\":\"${START}T00:00:00Z\",\"End\":\"${END}T00:00:00Z\"},\"BudgetType\":\"COST\",\"CostTypes\":{\"IncludeCredit\":false,\"IncludeRefund\":false}}" || die budget
fi
if ! aws budgets describe-budget-actions-for-budget $B --query 'Actions[].Definition.SsmActionDefinition.InstanceIds[]' --output text | grep -q "$INSTANCE"; then need ALERT_TO
  role $RS budgets.amazonaws.com "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"ec2:DescribeInstanceStatus\",\"Resource\":\"*\",$VIA},{\"Effect\":\"Allow\",\"Action\":\"ec2:StopInstances\",\"Resource\":\"arn:aws:ec2:$REGION:$ACC:instance/$INSTANCE\",$VIA},{\"Effect\":\"Allow\",\"Action\":\"ssm:StartAutomationExecution\",\"Resource\":[\"arn:aws:ssm:*:*:automation-definition/AWS-StopEC2Instance:*\",\"arn:aws:ssm:*:*:document/AWS-StopEC2Instance\",\"arn:aws:ssm:*:$ACC:automation-execution/*\"]}]}"
  [ $FRESH = 0 ] || sleep 12
  aws budgets create-budget-action $B --notification-type ACTUAL --action-type RUN_SSM_DOCUMENTS --action-threshold "ActionThresholdValue=$STOP_AT,ActionThresholdType=ABSOLUTE_VALUE" --definition "SsmActionDefinition={ActionSubType=STOP_EC2_INSTANCES,Region=$REGION,InstanceIds=[$INSTANCE]}" --execution-role-arn "arn:aws:iam::$ACC:role/$RS" --approval-model AUTOMATIC --subscribers "SubscriptionType=EMAIL,Address=$ALERT_TO" >/dev/null || die "auto-stop"
fi
TOPIC=$(aws sns create-topic --name $FN --query TopicArn --output text) || die topic
FRESH=0; role $RL lambda.amazonaws.com "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"ce:GetCostAndUsage\",\"Resource\":\"*\"},{\"Effect\":\"Allow\",\"Action\":\"sns:Publish\",\"Resource\":\"$TOPIC\"},{\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogGroup\",\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"arn:aws:logs:$REGION:$ACC:*\"}]}"
[ $FRESH = 0 ] || sleep 12
rm -f "$W/f.zip"; zip -qj "$W/f.zip" weekly_cost_report.py; ENVV="Variables={TOPIC=$TOPIC,BUDGET=$BUDGET,WEEK_LIMIT=${WEEK_LIMIT:-6.5},START=$START,END=$END}"
if aws lambda get-function --function-name $FN >/dev/null 2>&1; then
  { aws lambda update-function-code --function-name $FN --zip-file "fileb://$W/f.zip" >/dev/null && aws lambda wait function-updated --function-name $FN && aws lambda update-function-configuration --function-name $FN --environment "$ENVV" >/dev/null; } || die lambda
else aws lambda create-function --function-name $FN --runtime python3.13 --handler weekly_cost_report.handler --timeout 60 --role "arn:aws:iam::$ACC:role/$RL" --environment "$ENVV" --zip-file "fileb://$W/f.zip" >/dev/null || die lambda; fi
RULE=$(aws events put-rule --name $FN --schedule-expression 'cron(30 3 ? * MON *)' --description 'Mondays 9:00 IST' --query RuleArn --output text) || die schedule
FA=$(aws lambda get-function --function-name $FN --query Configuration.FunctionArn --output text)
aws lambda add-permission --function-name $FN --statement-id weekly --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn "$RULE" >/dev/null 2>&1
[ "$(aws events put-targets --rule $FN --targets "Id=1,Arn=$FA" --query FailedEntryCount --output text)" = 0 ] || die "schedule target"
echo "$BUDGET_NAME: alerts and auto-stop at \$$STOP_AT ready; cost report runs Mondays 9:00 IST"
[ -n "$(aws sns list-subscriptions-by-topic --topic-arn "$TOPIC" --query 'Subscriptions[].Protocol' --output text)" ] || echo "NEXT: the user sets ALERT_TO in $CFG and runs: migrate.sh subscribe"
