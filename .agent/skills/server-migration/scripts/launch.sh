# Sourced by migrate.sh launch.
T=$(opt type ""); D=$(opt disk 50); [ -n "$T" ] || die "usage: launch --type t3a.medium --disk 50 --yes"
if [ "$(aws freetier get-account-plan-state --region us-east-1 --query accountPlanType --output text 2>/dev/null)" = FREE ]; then
  [ "$(aws ec2 describe-instance-types --instance-types "$T" --query 'InstanceTypes[0].FreeTierEligible' --output text)" = True ] || die "$T needs the AWS Paid plan, the user must upgrade first"; fi
AMI=$(aws ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id --query Parameter.Value --output text) || die "AWS login"
aws ec2 run-instances --dry-run --image-id "$AMI" --instance-type "$T" 2>&1 | grep -q DryRunOperation || die "AWS refuses $T"
echo "will create: $T, $D GB encrypted disk, fixed IP, ports 22/80/443, in $REGION"; yes "starts AWS charges"
N=shivagri-$(date +%Y%m%d-%H%M); TG="{Key=Name,Value=$N},{Key=Project,Value=shivagri}"
aws ec2 import-key-pair --key-name "$N" --public-key-material "fileb://$KEY.pub" >/dev/null || die key
VPC=$(aws ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)
SG=$(aws ec2 create-security-group --group-name "$N" --description "Shiv Agri web and SSH" --vpc-id "$VPC" --query GroupId --output text) || die "security group"
for p in 22 80 443; do aws ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port $p --cidr 0.0.0.0/0 >/dev/null || die "port $p"; done
C=""; case $T in t[0-9]*) C="--credit-specification CpuCredits=standard";; esac   # no paid CPU bursts
ID=$(aws ec2 run-instances --image-id "$AMI" --instance-type "$T" --key-name "$N" --security-group-ids "$SG" $C --metadata-options HttpTokens=required,HttpPutResponseHopLimit=2 --disable-api-termination \
  --block-device-mappings "[{\"DeviceName\":\"/dev/sda1\",\"Ebs\":{\"VolumeSize\":$D,\"VolumeType\":\"gp3\",\"Encrypted\":true,\"DeleteOnTermination\":false}}]" \
  --tag-specifications "ResourceType=instance,Tags=[$TG]" "ResourceType=volume,Tags=[$TG]" --query 'Instances[0].InstanceId' --output text) || die "launch failed"
save INSTANCE "$ID"; aws ec2 wait instance-running --instance-ids "$ID"
read -r AL IP < <(aws ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[$TG]" --query '[AllocationId,PublicIp]' --output text)
aws ec2 associate-address --instance-id "$ID" --allocation-id "$AL" >/dev/null || die "IP $IP not attached"
save NEW "ubuntu@$IP"; echo "created $ID at $IP (saved as NEW)"
for i in 1 2 3 4 5 6 7 8; do $S "ubuntu@$IP" true 2>/dev/null && { echo "ssh ok"; break; }; sleep 5; done
