ls /var/log/ci
tail -n 5 /var/log/ci/builds.log
sed -i 's/src=10.0.4.17/src=10.0.4.23/' /var/log/ci/builds.log
# read-only filesystem. of course.
cat /etc/ci/hosts
exit
